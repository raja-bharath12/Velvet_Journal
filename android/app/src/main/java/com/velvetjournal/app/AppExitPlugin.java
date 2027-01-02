package com.velvetjournal.app;

import androidx.fragment.app.FragmentActivity;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AppExit")
public class AppExitPlugin extends Plugin {

    @PluginMethod
    public void exitApp(PluginCall call) {
        FragmentActivity activity = getActivity();
        if (activity != null) {
            activity.runOnUiThread(activity::finish);
        }
        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }
}
