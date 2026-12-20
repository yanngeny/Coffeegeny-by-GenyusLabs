package com.genyuslabs.coffeegeny;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.widget.RemoteViews;

/**
 * Widget d'écran d'accueil « Refaire mon café » : le café en cours et sa recette, et un bouton qui ouvre
 * l'appli directement sur la tasse (lien com.genyuslabs.coffeegeny://launch). Le texte est fourni par l'appli
 * (plugin CoffeegenyWidget) et gardé dans ses préférences privées ; le widget ne lit rien d'autre.
 */
public class CoffeeWidget extends AppWidgetProvider {

    static final String PREFS = "coffeegeny_widget";
    static final String LAUNCH_URL = "com.genyuslabs.coffeegeny://launch";

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) {
            manager.updateAppWidget(id, views(context));
        }
    }

    static RemoteViews views(Context context) {
        SharedPreferences p = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_coffee);
        v.setTextViewText(R.id.widget_title, p.getString("title", context.getString(R.string.widget_empty_title)));
        v.setTextViewText(R.id.widget_subtitle, p.getString("subtitle", context.getString(R.string.widget_empty_subtitle)));
        v.setTextViewText(R.id.widget_action, p.getString("action", context.getString(R.string.widget_action)));

        Intent launch = new Intent(context, MainActivity.class)
                .setAction(Intent.ACTION_VIEW)
                .setData(Uri.parse(LAUNCH_URL))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        v.setOnClickPendingIntent(R.id.widget_action, PendingIntent.getActivity(context, 1, launch,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));

        Intent open = new Intent(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        v.setOnClickPendingIntent(R.id.widget_root, PendingIntent.getActivity(context, 2, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        return v;
    }

    /** Redessine tous les widgets posés sur l'écran d'accueil. */
    static void refresh(Context context) {
        AppWidgetManager m = AppWidgetManager.getInstance(context);
        int[] ids = m.getAppWidgetIds(new ComponentName(context, CoffeeWidget.class));
        for (int id : ids) {
            m.updateAppWidget(id, views(context));
        }
    }
}
