package com.told.weight;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.widget.Toast;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * C-130H weight & balance (Form F), packaged for Android.
 *
 * The app shows the same passphrase-locked web app as the GitHub Pages site. Its files
 * (unlock page + encrypted payload.bin) are bundled in assets/www and served to the
 * WebView under a private https address, so the page is a secure context (Web Crypto
 * works) and nothing is downloaded: the app is fully offline.
 */
public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final int SAVE_PDF = 1;
    private WebView web;
    private byte[] pendingPdf;

    /** Lets the page save the filled Form F as a PDF and print it (a WebView cannot download or print by itself). */
    public class Bridge {
        @JavascriptInterface
        public void savePdf(String base64, String name) {
            final byte[] data = Base64.decode(base64, Base64.DEFAULT);
            final String fname = name == null || name.isEmpty() ? "FormF.pdf" : name;
            runOnUiThread(() -> {
                pendingPdf = data;
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);   // system "save as": no storage permission needed
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("application/pdf");
                i.putExtra(Intent.EXTRA_TITLE, fname);
                startActivityForResult(i, SAVE_PDF);
            });
        }

        @JavascriptInterface
        public void print(String jobName) {
            final String job = jobName == null || jobName.isEmpty() ? "Form F" : jobName;
            runOnUiThread(() -> {
                PrintManager pm = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                PrintAttributes attrs = new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.NA_LETTER).build();
                pm.print(job, web.createPrintDocumentAdapter(job), attrs);   // includes "Save as PDF"
            });
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != SAVE_PDF) return;
        byte[] pdf = pendingPdf; pendingPdf = null;
        if (resultCode != RESULT_OK || data == null || data.getData() == null || pdf == null) return;
        try (OutputStream out = getContentResolver().openOutputStream(data.getData())) {
            out.write(pdf);
            Toast.makeText(this, "Form F saved", Toast.LENGTH_SHORT).show();
        } catch (Exception e) {
            Toast.makeText(this, "Could not save the PDF: " + e.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);          // remembers inputs and the unlock key on the phone
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (!HOST.equals(u.getHost())) return null;
                String path = u.getPath();
                if (path == null || path.equals("/")) path = "/index.html";
                String mime = mime(path);
                try {
                    InputStream in = getAssets().open("www" + path);
                    return new WebResourceResponse(mime, mime.startsWith("text/") || mime.endsWith("javascript") ? "utf-8" : null, in);
                } catch (IOException e) {
                    WebResourceResponse nf = new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
                    nf.setStatusCodeAndReasonPhrase(404, "Not Found");
                    return nf;
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                return !HOST.equals(req.getUrl().getHost()); // stay inside the app, never open other sites
            }
        });
        web.addJavascriptInterface(new Bridge(), "AndroidBridge");   // only the app's own pages are ever loaded
        setContentView(web);
        web.loadUrl("https://" + HOST + "/index.html");
    }

    private static String mime(String p) {
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js")) return "application/javascript";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".webmanifest") || p.endsWith(".json")) return "application/json";
        return "application/octet-stream";
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }
}
