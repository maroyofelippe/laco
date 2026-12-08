import java.util.Properties

plugins {
    id("com.android.application")
    // O plugin do Flutter deve vir depois do plugin Android (ele cuida do Kotlin, como no modelo do Flutter 3.50)
    id("dev.flutter.flutter-gradle-plugin")
}

// Chave de release: android/key.properties (fora do git) aponta para o .jks guardado fora do repositório.
// Ver "Gerar o APK de release" no README.
val keyProps = Properties().apply {
    val f = rootProject.file("key.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}
val hasReleaseKey = keyProps.getProperty("storeFile")?.let { file(it).exists() } == true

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

    signingConfigs {
        if (hasReleaseKey) {
            create("release") {
                storeFile = file(keyProps.getProperty("storeFile"))
                storePassword = keyProps.getProperty("storePassword")
                keyAlias = keyProps.getProperty("keyAlias")
                keyPassword = keyProps.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            // Sem a chave, o build de release falha (abaixo) em vez de sair assinado com a chave de debug
            if (hasReleaseKey) signingConfig = signingConfigs.getByName("release")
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

// Falha cedo e com explicação se alguém tentar gerar o release sem a chave
gradle.taskGraph.whenReady {
    if (!hasReleaseKey && allTasks.any { it.name.contains("Release") && it.project == project }) {
        throw GradleException(
            "Chave de release não encontrada. Crie android/key.properties apontando para o .jks (ver README, \"Gerar o APK de release\")."
        )
    }
}

dependencies {
    coreLibraryDesugaring("com.android.tools:desugar_jdk_libs:2.1.4")
}
