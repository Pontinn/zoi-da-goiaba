package com.pontin.zoidagoiaba;

import android.app.Activity;
import android.content.pm.ActivityInfo;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Orientacao em tempo de execucao (D21): retrato fora do player e paisagem
 * pelo sensor (as duas paisagens) no player. Local ao app, sem dependencia nova.
 */
@CapacitorPlugin(name = "ZoiOrientation")
public class ZoiOrientationPlugin extends Plugin {

    @PluginMethod
    public void lock(PluginCall call) {
        String mode = call.getString("mode");
        final int value;
        if ("portrait".equals(mode)) {
            value = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT;
        } else if ("landscape".equals(mode)) {
            value = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE;
        } else {
            call.reject("modo de orientacao invalido");
            return;
        }
        Activity activity = getActivity();
        activity.runOnUiThread(() -> {
            activity.setRequestedOrientation(value);
            call.resolve();
        });
    }
}
