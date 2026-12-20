package com.genyuslabs.coffeegeny;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(CoffeegenyOcrPlugin.class);
        registerPlugin(CoffeegenyWidgetPlugin.class);
        registerPlugin(CoffeegenyHealthPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
