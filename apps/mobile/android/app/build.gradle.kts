plugins {
    id("com.android.application")
    // O plugin do Flutter deve vir depois do plugin Android (ele cuida do Kotlin, como no modelo do Flutter 3.50)
    id("dev.flutter.flutter-gradle-plugin")
}

android {
    // Identificador provisório: troque pelo definitivo antes de publicar na Play Store
    namespace = "br.app.laco"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
        // Exigido por flutter_local_notifications
        isCoreLibraryDesugaringEnabled = true
    }

    defaultConfig {
        applicationId = "br.app.laco"
        // 23: armazenamento seguro (Keystore) e plugins de ML Kit/Firebase
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        versionCode = flutter.versionCode
        versionName = flutter.versionName
        multiDexEnabled = true
    }

    buildTypes {
        release {
            // Assine com a sua chave de release antes de publicar (ver README)
            signingConfig = signingConfigs.getByName("debug")
            isMinifyEnabled = false
            isShrinkResources = false
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}

dependencies {
    coreLibraryDesugaring("com.android.tools:desugar_jdk_libs:2.1.4")
}
