package com.genyuslabs.coffeegeny;

import android.content.Context;
import android.content.SharedPreferences;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Texte du widget « Refaire mon café » : titre, sous-titre et libellé du bouton, fournis par l'appli. */
@CapacitorPlugin(name = "CoffeegenyWidget")
public class CoffeegenyWidgetPlugin extends Plugin {

    @PluginMethod
    public void update(PluginCall call) {
        SharedPreferences.Editor e = getContext().getSharedPreferences(CoffeeWidget.PREFS, Context.MODE_PRIVATE).edit();
        put(e, "title", call.getString("title"));
        put(e, "subtitle", call.getString("subtitle"));
        put(e, "action", call.getString("action"));
        e.apply();
        CoffeeWidget.refresh(getContext());
        call.resolve();
    }

    private static void put(SharedPreferences.Editor e, String key, String value) {
        if (value == null || value.isEmpty()) {
            e.remove(key);
        } else {
            e.putString(key, value);
        }
    }
}
