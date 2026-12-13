package com.pontin.zoidagoiaba;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Plugin local precisa ser registrado ANTES do super.onCreate, que monta a ponte (D21).
        registerPlugin(ZoiOrientationPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // A transmissao toca com som sem exigir toque (P-S3); o botao
        // "Toque para ativar o som" fica como defesa extra no player.
        getBridge().getWebView().getSettings().setMediaPlaybackRequiresUserGesture(false);
    }
}
