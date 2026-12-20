package com.genyuslabs.coffeegeny;

import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.time.Instant;

// Santé Connect : écrit la caféine estimée d'une tasse (enregistrement « nutrition »), Android 14+ seulement.
// Capacitor inspecte toutes les méthodes de ce module au démarrage : aucune ne doit mentionner un type d'Android 14.
// Le travail se fait dans HealthApi34, appelé uniquement après vérification de la version.
@CapacitorPlugin(name = "CoffeegenyHealth", permissions = { @Permission(alias = "health", strings = { "android.permission.health.WRITE_NUTRITION" }) })
public class CoffeegenyHealthPlugin extends Plugin {

    private boolean available() {
        if (Build.VERSION.SDK_INT < 34) return false;
        try {
            return HealthApi34.available(getContext());
        } catch (Throwable t) {
            return false;
        }
    }

    private JSObject state() {
        JSObject r = new JSObject();
        boolean ok = available();
        r.put("available", ok);
        r.put("granted", ok && getPermissionState("health") == PermissionState.GRANTED);
        return r;
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(state());
    }

    @PluginMethod
    public void request(PluginCall call) {
        if (!available() || getPermissionState("health") == PermissionState.GRANTED) call.resolve(state());
        else requestPermissionForAlias("health", call, "afterPermission");
    }

    @PermissionCallback
    private void afterPermission(PluginCall call) {
        call.resolve(state());
    }

    @PluginMethod
    public void writeCaffeine(PluginCall call) {
        String id = call.getString("id");
        Double mg = call.getDouble("mg");
        if (!available() || id == null || mg == null || mg <= 0) {
            call.reject("Santé Connect indisponible ou tasse incomplète");
            return;
        }
        try {
            HealthApi34.writeCaffeine(getContext(), id, mg, call.getString("at", Instant.now().toString()), call.getString("name", "Café"), (err) -> {
                if (err == null) call.resolve();
                else call.reject(err);
            });
        } catch (Throwable t) {
            call.reject(String.valueOf(t.getMessage()));
        }
    }

    @PluginMethod
    public void remove(PluginCall call) {
        String id = call.getString("id");
        if (!available() || id == null) {
            call.resolve();
            return;
        }
        try {
            HealthApi34.remove(getContext(), id, (err) -> call.resolve());
        } catch (Throwable t) {
            call.resolve();
        }
    }
}
