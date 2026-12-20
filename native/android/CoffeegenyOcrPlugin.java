package com.genyuslabs.coffeegeny;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Matrix;
import android.media.ExifInterface;
import android.net.Uri;
import android.provider.MediaStore;
import android.util.Base64;

import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * Lecture de texte sur une photo (étiquette d’un paquet de café), entièrement sur le téléphone :
 * le modèle ML Kit est embarqué, aucune connexion ni service en ligne.
 *
 * scan() ouvre l'appareil photo ; la photo est écrite dans le cache privé de l'appli
 * (jamais dans la photothèque), lue, puis supprimée aussitôt, que la lecture réussisse ou non.
 * Option source : « camera » (par défaut) ou « gallery » (une image de la photothèque, copiée dans le cache
 * privé, lue puis supprimée de la même façon).
 * Options : ocr (lire le texte, par défaut oui) et thumbnail (renvoyer aussi une miniature JPEG en base64 :
 * 480 px pour la photo du paquet ; thumbSize / thumbQuality pour une image plus grande, comme celle de l'écran
 * d'une balance, lue ensuite par le lecteur d'afficheur à segments de l'appli).
 */
@CapacitorPlugin(name = "CoffeegenyOcr")
public class CoffeegenyOcrPlugin extends Plugin {

    private TextRecognizer recognizer;

    private TextRecognizer recognizer() {
        if (recognizer == null) {
            recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
        }
        return recognizer;
    }

    private File scanFile() {
        File dir = new File(getContext().getCacheDir(), "scan");
        //noinspection ResultOfMethodCallIgnored
        dir.mkdirs();
        return new File(dir, "scan.jpg");
    }

    private static void wipe(File f) {
        if (f != null && f.exists()) {
            //noinspection ResultOfMethodCallIgnored
            f.delete();
        }
    }

    @PluginMethod
    public void scan(PluginCall call) {
        // source « gallery » : une photo déjà prise, choisie dans la photothèque (aucune autorisation nécessaire).
        if ("gallery".equals(call.getString("source", "camera"))) {
            try {
                Intent pick = new Intent(Intent.ACTION_GET_CONTENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE);
                startActivityForResult(call, Intent.createChooser(pick, null), "galleryResult");
            } catch (Exception e) {
                call.reject("Photothèque indisponible : " + e.getMessage());
            }
            return;
        }
        try {
            File f = scanFile();
            wipe(f);
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
            Intent intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE)
                    .putExtra(MediaStore.EXTRA_OUTPUT, uri)
                    .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivityForResult(call, intent, "scanResult");
        } catch (Exception e) {
            call.reject("Appareil photo indisponible : " + e.getMessage());
        }
    }

    @ActivityCallback
    private void galleryResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        File f = scanFile();
        wipe(f);
        Intent data = result.getData();
        Uri uri = data == null ? null : data.getData();
        if (result.getResultCode() == Activity.RESULT_OK && uri != null) {
            // Copie dans le cache privé, pour lire l'image et son orientation comme une photo de l'appareil.
            try (InputStream in = getContext().getContentResolver().openInputStream(uri); OutputStream out = new FileOutputStream(f)) {
                byte[] buf = new byte[16384];
                int n;
                while (in != null && (n = in.read(buf)) > 0) out.write(buf, 0, n);
            } catch (Exception e) {
                wipe(f);
            }
        }
        process(call, result.getResultCode(), f);
    }

    @ActivityCallback
    private void scanResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        process(call, result.getResultCode(), scanFile());
    }

    /** Photo prise ou choisie (dans le cache privé) : miniature et lecture du texte, puis suppression. */
    private void process(PluginCall call, int resultCode, File f) {
        if (resultCode != Activity.RESULT_OK || !f.exists() || f.length() == 0) {
            wipe(f);
            JSObject out = new JSObject();
            out.put("text", "");
            out.put("cancelled", true);
            call.resolve(out);
            return;
        }
        try {
            Bitmap bmp = decode(f);
            wipe(f);
            if (bmp == null) {
                call.reject("Image illisible");
                return;
            }
            Boolean wantThumb = call.getBoolean("thumbnail", false);
            Boolean wantText = call.getBoolean("ocr", true);
            Integer size = call.getInt("thumbSize", 480);
            Integer quality = call.getInt("thumbQuality", 70);
            String thumb = Boolean.TRUE.equals(wantThumb) ? thumbnail(bmp, Math.max(120, Math.min(2000, size == null ? 480 : size)), Math.max(40, Math.min(95, quality == null ? 70 : quality))) : null;
            if (Boolean.FALSE.equals(wantText)) {
                JSObject out = new JSObject();
                out.put("text", "");
                if (thumb != null) out.put("thumb", thumb);
                call.resolve(out);
                return;
            }
            recognize(call, bmp, thumb);
        } catch (Exception e) {
            wipe(f);
            call.reject("Lecture impossible : " + e.getMessage());
        }
    }

    /** Charge la photo en taille réduite (≈ 2000 px) et la remet à l'endroit d'après l'EXIF. */
    private static Bitmap decode(File f) throws Exception {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeFile(f.getAbsolutePath(), bounds);
        int sample = 1;
        while (Math.max(bounds.outWidth, bounds.outHeight) / (sample * 2) >= 2000) sample *= 2;
        BitmapFactory.Options opts = new BitmapFactory.Options();
        opts.inSampleSize = sample;
        Bitmap bmp = BitmapFactory.decodeFile(f.getAbsolutePath(), opts);
        if (bmp == null) return null;
        int orientation = new ExifInterface(f.getAbsolutePath()).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL);
        int deg = orientation == ExifInterface.ORIENTATION_ROTATE_90 ? 90 : orientation == ExifInterface.ORIENTATION_ROTATE_180 ? 180 : orientation == ExifInterface.ORIENTATION_ROTATE_270 ? 270 : 0;
        if (deg == 0) return bmp;
        Matrix m = new Matrix();
        m.postRotate(deg);
        return Bitmap.createBitmap(bmp, 0, 0, bmp.getWidth(), bmp.getHeight(), m, true);
    }

    /** Image JPEG réduite (max px au plus grand côté) en base64, sans retour à la ligne. */
    private static String thumbnail(Bitmap bmp, int max, int quality) {
        float r = Math.min(1f, (float) max / Math.max(bmp.getWidth(), bmp.getHeight()));
        Bitmap small = r < 1f ? Bitmap.createScaledBitmap(bmp, Math.max(1, Math.round(bmp.getWidth() * r)), Math.max(1, Math.round(bmp.getHeight() * r)), true) : bmp;
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        small.compress(Bitmap.CompressFormat.JPEG, quality, out);
        return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
    }

    private void recognize(PluginCall call, Bitmap bmp) {
        recognize(call, bmp, null);
    }

    private void recognize(PluginCall call, Bitmap bmp, String thumb) {
        recognizer().process(InputImage.fromBitmap(bmp, 0))
                .addOnSuccessListener(result -> {
                    JSObject out = new JSObject();
                    out.put("text", result.getText());
                    if (thumb != null) out.put("thumb", thumb);
                    call.resolve(out);
                })
                .addOnFailureListener(e -> call.reject("Lecture impossible : " + e.getMessage()));
    }

    /** Lecture d'une image déjà fournie (JPEG en base64), sans rien écrire sur le téléphone. */
    @PluginMethod
    public void readText(PluginCall call) {
        String b64 = call.getString("image");
        if (b64 == null || b64.isEmpty()) {
            call.reject("Aucune image");
            return;
        }
        try {
            byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
            Bitmap bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
            if (bmp == null) {
                call.reject("Image illisible");
                return;
            }
            recognize(call, bmp);
        } catch (Exception e) {
            call.reject("Lecture impossible : " + e.getMessage());
        }
    }

    @Override
    protected void handleOnDestroy() {
        wipe(scanFile());
        if (recognizer != null) {
            recognizer.close();
            recognizer = null;
        }
    }
}
