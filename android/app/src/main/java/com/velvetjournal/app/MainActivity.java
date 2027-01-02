package com.velvetjournal.app;

import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(BiometricLockPlugin.class);
        registerPlugin(DailyReminderPlugin.class);
        registerPlugin(AppExitPlugin.class);
        registerPlugin(PdfExportPlugin.class);
        super.onCreate(savedInstanceState);
        // Protect private diary content from screenshots, screen recording, and Recents thumbnails
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        EdgeToEdge.enable(this);

        // Route left/right edge swipe & system back through the app's back stack;
        // exits cleanly once the user confirms at the root screen.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView == null) {
                    finish();
                    return;
                }
                webView.evaluateJavascript(
                    "Boolean(window.__vjHandleBack && window.__vjHandleBack())",
                    result -> {
                        if (!"true".equals(result)) {
                            finish();
                        }
                    }
                );
            }
        });
    }
}
