package com.genyuslabs.coffeegeny;

import android.annotation.SuppressLint;
import android.content.Context;
import android.health.connect.HealthConnectException;
import android.health.connect.HealthConnectManager;
import android.health.connect.InsertRecordsResponse;
import android.health.connect.RecordIdFilter;
import android.health.connect.datatypes.Metadata;
import android.health.connect.datatypes.NutritionRecord;
import android.health.connect.datatypes.units.Mass;
import android.os.OutcomeReceiver;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.Collections;

// Tout ce qui touche à Santé Connect (Android 14+) vit ici, et seulement ici.
// Cette classe n'est chargée qu'après une vérification de version : sur Android 13 ou moins, ses types
// n'existent pas, et les avoir dans le module Capacitor (qu'il inspecte au démarrage) fait planter l'appli.
@SuppressLint("NewApi")
final class HealthApi34 {

    interface Done {
        void done(String error);
    }

    private HealthApi34() {}

    static boolean available(Context ctx) {
        return ctx.getSystemService(HealthConnectManager.class) != null;
    }

    static void writeCaffeine(Context ctx, String id, double mg, String at, String name, Done cb) {
        HealthConnectManager hc = ctx.getSystemService(HealthConnectManager.class);
        if (hc == null) {
            cb.done("Santé Connect indisponible");
            return;
        }
        Instant start;
        try {
            start = Instant.parse(at);
        } catch (Exception e) {
            start = Instant.now();
        }
        ZoneOffset zone = ZoneId.systemDefault().getRules().getOffset(start);
        NutritionRecord record = new NutritionRecord.Builder(new Metadata.Builder().setClientRecordId("coffeegeny-" + id).build(), start, start.plusSeconds(60))
            .setStartZoneOffset(zone)
            .setEndZoneOffset(zone)
            .setCaffeine(Mass.fromGrams(mg / 1000.0))
            .setMealName(name)
            .build();
        hc.insertRecords(Collections.singletonList(record), ctx.getMainExecutor(), new OutcomeReceiver<InsertRecordsResponse, HealthConnectException>() {
            @Override
            public void onResult(InsertRecordsResponse response) {
                cb.done(null);
            }

            @Override
            public void onError(HealthConnectException error) {
                cb.done(String.valueOf(error.getMessage()));
            }
        });
    }

    static void remove(Context ctx, String id, Done cb) {
        HealthConnectManager hc = ctx.getSystemService(HealthConnectManager.class);
        if (hc == null) {
            cb.done(null);
            return;
        }
        hc.deleteRecords(Collections.singletonList(RecordIdFilter.fromClientRecordId(NutritionRecord.class, "coffeegeny-" + id)), ctx.getMainExecutor(), new OutcomeReceiver<Void, HealthConnectException>() {
            @Override
            public void onResult(Void v) {
                cb.done(null);
            }

            @Override
            public void onError(HealthConnectException error) {
                cb.done(null);
            }
        });
    }
}
