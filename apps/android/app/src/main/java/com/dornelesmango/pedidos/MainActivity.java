package com.dornelesmango.pedidos;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(AtualizadorPlugin.class);
        registerPlugin(RelatorioPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // Voltar fecha a janela, a ficha ou a tela aberta (window.Voltar, em app-src/nativo.js).
        // Sem nada para fechar, o app vai para o fundo sem perder o que está na tela.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView web = getBridge() == null ? null : getBridge().getWebView();
                if (web == null) {
                    moveTaskToBack(true);
                    return;
                }
                web.evaluateJavascript("!!(window.Voltar && window.Voltar.voltar())", (tratou) -> {
                    if (!"true".equals(tratou)) moveTaskToBack(true);
                });
            }
        });
    }
}
