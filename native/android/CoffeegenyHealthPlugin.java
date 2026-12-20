package com.genyuslabs.coffeegeny;

import android.annotation.SuppressLint;
import android.health.connect.HealthConnectException;
import android.health.connect.HealthConnectManager;
import android.health.connect.InsertRecordsResponse;
import android.health.connect.RecordIdFilter;
import android.health.connect.datatypes.Metadata;
import android.health.connect.datatypes.NutritionRecord;
import android.health.connect.datatypes.units.Mass;
import android.os.Build;
import android.os.OutcomeReceiver;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.Collections;

// Santé Connect intégré à Android 14+ : écrit la caféine estimée d'une tasse (enregistrement « nutrition »).
// Toutes les méthodes vérifient d'abord Android 14 (manager() renvoie null avant) : d'où le SuppressLint.
// L'identifiant de la tasse sert d'identifiant client : réécrire la même tasse la met à jour au lieu de la doubler.
@SuppressLint("NewApi")
@CapacitorPlugin(name = "CoffeegenyHealth", permissions = { @Permission(alias = "health", strings = { "android.permission.health.WRITE_NUTRITION" }) })
public class CoffeegenyHealthPlugin extends Plugin {

    private static boolean supported() {
        return Build.VERSION.SDK_INT >= 34;
    }

    private HealthConnectManager manager() {
        return supported() ? getContext().getSystemService(HealthConnectManager.class) : null;
    }

    private JSObject state() {
        JSObject r = new JSObject();
        boolean ok = manager() != null;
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
        if (manager() == null) {
            call.resolve(state());
            return;
        }
        if (getPermissionState("health") == PermissionState.GRANTED) call.resolve(state());
        else requestPermissionForAlias("health", call, "afterPermission");
    }

    @PermissionCallback
    private void afterPermission(PluginCall call) {
        call.resolve(state());
    }

    @PluginMethod
    public void writeCaffeine(PluginCall call) {
        HealthConnectManager hc = manager();
        String id = call.getString("id");
        Double mg = call.getDouble("mg");
        if (hc == null || id == null || mg == null || mg <= 0) {
            call.reject("Santé Connect indisponible ou tasse incomplète");
            return;
        }
        Instant start;
        try {
            start = Instant.parse(call.getString("at", Instant.now().toString()));
        } catch (Exception e) {
            start = Instant.now();
        }
        ZoneOffset zone = ZoneId.systemDefault().getRules().getOffset(start);
        NutritionRecord record = new NutritionRecord.Builder(new Metadata.Builder().setClientRecordId("coffeegeny-" + id).build(), start, start.plusSeconds(60))
            .setStartZoneOffset(zone)
            .setEndZoneOffset(zone)
            .setCaffeine(Mass.fromGrams(mg / 1000.0))
            .setMealName(call.getString("name", "Café"))
            .build();
        hc.insertRecords(Collections.singletonList(record), getContext().getMainExecutor(), new OutcomeReceiver<InsertRecordsResponse, HealthConnectException>() {
            @Override
            public void onResult(InsertRecordsResponse response) {
                call.resolve();
            }

            @Override
            public void onError(HealthConnectException error) {
                call.reject(error.getMessage());
            }
        });
    }

    @PluginMethod
    public void remove(PluginCall call) {
        HealthConnectManager hc = manager();
        String id = call.getString("id");
        if (hc == null || id == null) {
            call.resolve();
            return;
        }
        hc.deleteRecords(Collections.singletonList(RecordIdFilter.fromClientRecordId(NutritionRecord.class, "coffeegeny-" + id)), getContext().getMainExecutor(), new OutcomeReceiver<Void, HealthConnectException>() {
            @Override
            public void onResult(Void v) {
                call.resolve();
            }

            @Override
            public void onError(HealthConnectException error) {
                call.resolve();
            }
        });
    }
}
