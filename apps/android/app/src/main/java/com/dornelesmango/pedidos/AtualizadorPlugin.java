package com.dornelesmango.pedidos;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;

/**
 * Atualização do app pelo próprio app (sem Play Store).
 * info(): versão instalada.
 * instalar({url, sha256}): baixa o .apk (só do GitHub, por HTTPS), confere o SHA-256
 * e abre o instalador do Android. O Android ainda pede a confirmação da pessoa e só
 * aceita se o .apk tiver a mesma assinatura digital da versão instalada.
 */
@CapacitorPlugin(name = "Atualizador")
public class AtualizadorPlugin extends Plugin {

    private PackageInfo instalado() throws android.content.pm.PackageManager.NameNotFoundException {
        return getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
    }

    private static long codigoDe(PackageInfo p) {
        return Build.VERSION.SDK_INT >= 28 ? p.getLongVersionCode() : p.versionCode;
    }

    @PluginMethod
    public void info(PluginCall call) {
        try {
            PackageInfo pi = instalado();
            JSObject r = new JSObject();
            r.put("versao", pi.versionName);
            r.put("codigo", codigoDe(pi));
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Não deu para ler a versão", e);
        }
    }

    @PluginMethod
    public void instalar(PluginCall call) {
        final String url = call.getString("url", "");
        final String sha = call.getString("sha256", "").toLowerCase();
        if (!url.startsWith("https://raw.githubusercontent.com/gdornelles58/new-session1/")
                && !url.startsWith("https://github.com/gdornelles58/new-session1/")) {
            call.reject("Endereço de atualização não permitido");
            return;
        }
        if (!sha.matches("[0-9a-f]{64}")) {
            call.reject("Atualização sem código de conferência");
            return;
        }
        // Antes de baixar: sem a permissão, o download seria jogado fora e repetido.
        if (Build.VERSION.SDK_INT >= 26 && !getContext().getPackageManager().canRequestPackageInstalls()) {
            try {
                Intent perm = new Intent(
                        android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getContext().getPackageName()));
                perm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(perm);
            } catch (Exception e) {
                // Alguns aparelhos não têm essa tela: a mensagem do app explica o que ligar.
            }
            call.reject("Permita instalar atualizações do Pedidos Dorneles", "PERMISSAO");
            return;
        }
        new Thread(() -> {
            File dir = new File(getContext().getCacheDir(), "atualizacao");
            File apk = new File(dir, "pedidos-dorneles.apk");
            try {
                dir.mkdirs();
                File[] existentes = dir.listFiles();
                if (existentes != null) {
                    for (File f : existentes) f.delete();
                }
                MessageDigest md = MessageDigest.getInstance("SHA-256");
                HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
                con.setInstanceFollowRedirects(true);
                con.setConnectTimeout(20000);
                con.setReadTimeout(60000);
                if (con.getResponseCode() != 200) throw new Exception("HTTP " + con.getResponseCode());
                if (!con.getURL().getProtocol().equals("https")) throw new Exception("Conexão não segura");
                try (InputStream in = con.getInputStream(); FileOutputStream out = new FileOutputStream(apk)) {
                    byte[] buf = new byte[65536];
                    int n;
                    long total = 0;
                    while ((n = in.read(buf)) > 0) {
                        total += n;
                        if (total > 200L * 1024 * 1024) throw new Exception("Arquivo grande demais");
                        md.update(buf, 0, n);
                        out.write(buf, 0, n);
                    }
                } finally {
                    con.disconnect();
                }
                StringBuilder hex = new StringBuilder();
                for (byte b : md.digest()) hex.append(String.format("%02x", b));
                if (!hex.toString().equals(sha)) {
                    apk.delete();
                    call.reject("O arquivo baixado não confere", "ARQUIVO");
                    return;
                }
                // O arquivo certo para outro app, ou uma versão que não é mais nova, daria um erro confuso no instalador.
                PackageInfo novo = getContext().getPackageManager().getPackageArchiveInfo(apk.getPath(), 0);
                if (novo == null || !getContext().getPackageName().equals(novo.packageName) || codigoDe(novo) <= codigoDe(instalado())) {
                    apk.delete();
                    call.reject("O arquivo baixado não é uma versão mais nova deste app", "ARQUIVO");
                    return;
                }
                Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", apk);
                Intent it = new Intent(Intent.ACTION_VIEW);
                it.setDataAndType(uri, "application/vnd.android.package-archive");
                it.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(it);
                call.resolve();
            } catch (Exception e) {
                apk.delete();
                call.reject(e.getMessage() != null ? e.getMessage() : "Falha ao baixar", e);
            }
        }).start();
    }
}
