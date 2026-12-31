# Keep WebView JS bridge methods intact if minification is ever enabled
-keepclassmembers class com.aondoaver.memora.MainActivity$MemoraJsBridge {
    @android.webkit.JavascriptInterface <methods>;
}
