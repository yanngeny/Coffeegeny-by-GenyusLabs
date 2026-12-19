package com.genyuslabs.coffeegeny;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(CoffeegenyFilePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
