package com.dornelesmango.pedidos;

import android.app.Activity;
import android.content.Intent;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.OutputStream;

@CapacitorPlugin(name="Relatorio")
public class RelatorioPlugin extends Plugin {
    @PluginMethod
    public void salvar(PluginCall call) {
        String ext = call.getString("ext");
        if (!"pdf".equals(ext) && !"xlsx".equals(ext)) {
            call.reject("Formato inválido");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("pdf".equals(ext) ? "application/pdf" :
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        intent.putExtra(Intent.EXTRA_TITLE, "compras." + ext);
        startActivityForResult(call, intent, "gravar");
    }
    @ActivityCallback
    private void gravar(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            call.resolve();
            return;
        }
        try (OutputStream out = getContext().getContentResolver().openOutputStream(data.getData(), "wt")) {
            out.write(Base64.decode(call.getString("dados"), Base64.DEFAULT));
        } catch (Exception e) {
            call.reject("Erro ao salvar arquivo", e);
            return;
        }
        call.resolve();
    }
}
