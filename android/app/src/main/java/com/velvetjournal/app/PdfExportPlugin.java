package com.velvetjournal.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

@CapacitorPlugin(name = "PdfExport")
public class PdfExportPlugin extends Plugin {

    private WebView activePrintWebView;

    private static String sanitizeFilename(String raw) {
        String base = (raw == null || raw.trim().isEmpty()) ? "velvet-journal.pdf" : raw.trim();
        base = base.replaceAll("[^a-zA-Z0-9._-]", "-").replaceAll("-+", "-");
        if (!base.toLowerCase().endsWith(".pdf")) {
            base = base + ".pdf";
        }
        return base;
    }

    @PluginMethod
    public void savePdf(PluginCall call) {
        String base64 = call.getString("base64", "");
        String filename = sanitizeFilename(call.getString("filename", "velvet-journal.pdf"));
        boolean openAfterSave = Boolean.TRUE.equals(call.getBoolean("openAfterSave", true));

        if (base64 == null || base64.isEmpty()) {
            call.reject("Empty PDF data.");
            return;
        }

        byte[] pdfBytes;
        try {
            pdfBytes = Base64.decode(base64, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            call.reject("Invalid PDF encoding.");
            return;
        }

        Context context = getContext();
        String savedLocation;
        Uri shareUri = null;

        try {
            // 1. Write a shareable copy inside cache/shared/ (matches file_paths.xml)
            File sharedDir = new File(context.getCacheDir(), "shared");
            if (!sharedDir.exists() && !sharedDir.mkdirs()) {
                throw new IllegalStateException("Could not create cache share directory.");
            }
            File sharedFile = new File(sharedDir, filename);
            try (FileOutputStream fos = new FileOutputStream(sharedFile)) {
                fos.write(pdfBytes);
                fos.flush();
            }
            shareUri = FileProvider.getUriForFile(
                context,
                context.getPackageName() + ".fileprovider",
                sharedFile
            );

            // 2. Also save a persistent copy into Downloads/VelvetJournal
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver resolver = context.getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, filename);
                values.put(MediaStore.Downloads.MIME_TYPE, "application/pdf");
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/VelvetJournal");
                values.put(MediaStore.Downloads.IS_PENDING, 1);

                Uri dlUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (dlUri == null) {
                    throw new IllegalStateException("Could not create file in Downloads.");
                }
                try (OutputStream out = resolver.openOutputStream(dlUri)) {
                    if (out == null) throw new IllegalStateException("Could not open Downloads stream.");
                    out.write(pdfBytes);
                    out.flush();
                }
                ContentValues done = new ContentValues();
                done.put(MediaStore.Downloads.IS_PENDING, 0);
                resolver.update(dlUri, done, null, null);
                savedLocation = "Downloads/VelvetJournal/" + filename;
            } else {
                File dlRoot = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                File dlDir = new File(dlRoot, "VelvetJournal");
                if (!dlDir.exists()) dlDir.mkdirs();
                File dlFile = new File(dlDir, filename);
                try (FileOutputStream fos = new FileOutputStream(dlFile)) {
                    fos.write(pdfBytes);
                    fos.flush();
                }
                savedLocation = "VelvetJournal/" + filename;
            }
        } catch (Exception e) {
            call.reject("Could not save PDF: " + e.getMessage());
            return;
        }

        if (openAfterSave && shareUri != null) {
            final Uri targetUri = shareUri;
            Activity activity = getActivity();
            if (activity != null) {
                activity.runOnUiThread(() -> {
                    Intent viewIntent = new Intent(Intent.ACTION_VIEW);
                    viewIntent.setDataAndType(targetUri, "application/pdf");
                    viewIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                    try {
                        activity.startActivity(Intent.createChooser(viewIntent, "Open diary PDF"));
                    } catch (ActivityNotFoundException ignored) {
                        Intent shareIntent = new Intent(Intent.ACTION_SEND);
                        shareIntent.setType("application/pdf");
                        shareIntent.putExtra(Intent.EXTRA_STREAM, targetUri);
                        shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        try {
                            activity.startActivity(Intent.createChooser(shareIntent, "Save or share diary PDF"));
                        } catch (Exception ignored2) {
                            // File is already saved in Downloads
                        }
                    }
                });
            }
        }

        JSObject ret = new JSObject();
        ret.put("ok", true);
        ret.put("savedPath", savedLocation);
        ret.put("filename", filename);
        call.resolve(ret);
    }

    @PluginMethod
    public void printHtml(PluginCall call) {
        String rawTitle = call.getString("title", "Velvet Journal");
        String html = call.getString("html", "");
        if (html == null || html.trim().isEmpty()) {
            call.reject("Empty printable HTML.");
            return;
        }
        final String jobName = (rawTitle == null || rawTitle.trim().isEmpty()) ? "Velvet Journal" : rawTitle.trim();
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity unavailable.");
            return;
        }

        activity.runOnUiThread(() -> {
            try {
                if (activePrintWebView != null) {
                    activePrintWebView.destroy();
                    activePrintWebView = null;
                }
                WebView webView = new WebView(activity);
                webView.getSettings().setJavaScriptEnabled(false);
                webView.getSettings().setAllowFileAccess(false);
                webView.getSettings().setAllowContentAccess(false);
                activePrintWebView = webView;

                webView.setWebViewClient(new WebViewClient() {
                    @Override
                    public void onPageFinished(WebView view, String url) {
                        PrintManager printManager = (PrintManager) activity.getSystemService(Context.PRINT_SERVICE);
                        if (printManager == null) {
                            call.reject("Print service unavailable.");
                            return;
                        }
                        PrintDocumentAdapter adapter = view.createPrintDocumentAdapter(jobName);
                        printManager.print(jobName, adapter, new PrintAttributes.Builder().build());
                        JSObject ret = new JSObject();
                        ret.put("ok", true);
                        call.resolve(ret);
                    }
                });

                webView.loadDataWithBaseURL("https://localhost/", html, "text/html", "UTF-8", null);
            } catch (Exception e) {
                call.reject("Could not open Android Print dialog.");
            }
        });
    }
}
