# R8 optimization & keep rules for Magnet Blast (Capacitor 8 + AdMob + Cordova Purchase)

# Keep line numbers and annotations for Play Console crash deobfuscation & reflection
-keepattributes SourceFile,LineNumberTable,*Annotation*,Signature,InnerClasses,EnclosingMethod
-renamesourcefileattribute SourceFile

# Main activity
-keep public class com.magnetblast.game.MainActivity { *; }

# Capacitor WebView JS bridge & reflection-loaded plugins
-keepclassmembers class com.getcapacitor.** {
    @android.webkit.JavascriptInterface <methods>;
}
-keep public class com.getcapacitor.community.admob.** { *; }
-keep public class com.capacitorjs.plugins.** { *; }
-keep public class io.capawesome.capacitorjs.plugins.firebase.authentication.** { *; }
-keep public class androidx.credentials.** { *; }
-keep public class com.google.android.libraries.identity.googleid.** { *; }
-keep public class com.google.android.gms.auth.** { *; }

# Cordova & cordova-plugin-purchase (Google Play Billing)
-keep public class cc.fovea.** { *; }
-keep public class org.apache.cordova.** { *; }
-keep public class * extends org.apache.cordova.CordovaPlugin { *; }

# Prevent R8 failures on optional/compile-only references inside third-party plugins
-dontwarn org.apache.cordova.**
-dontwarn com.getcapacitor.community.admob.**
-dontwarn com.facebook.**
-dontwarn javax.annotation.**
