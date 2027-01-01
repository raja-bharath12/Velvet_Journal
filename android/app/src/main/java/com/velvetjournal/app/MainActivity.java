package com.velvetjournal.app;

import android.os.Bundle;
import android.view.WindowManager;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(BiometricLockPlugin.class);
        registerPlugin(DailyReminderPlugin.class);
        super.onCreate(savedInstanceState);
        // Protect private diary content from screenshots, screen recording, and Recents thumbnails
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        EdgeToEdge.enable(this);
    }
}
