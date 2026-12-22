plugins {
    id("com.android.application")
}

android {
    namespace = "com.rfteodoro.caoplay"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.rfteodoro.caoplay"
        minSdk = 24
        targetSdk = 34
        // No GitHub Actions o número do run vira o versionCode (sempre crescente);
        // localmente fica 1.
        versionCode = System.getenv("GITHUB_RUN_NUMBER")?.toIntOrNull() ?: 1
        versionName = "1.0"
    }

    // Assinatura fixa (caoplay.jks) para o APK poder ser atualizado por cima.
    // O keystore é gerado/restaurado pelo workflow e guardado na release apk-latest.
    signingConfigs {
        val keystore = file("../caoplay.jks")
        if (keystore.exists()) {
            create("caoplay") {
                storeFile = keystore
                storePassword = "caoplay123"
                keyAlias = "caoplay"
                keyPassword = "caoplay123"
            }
        }
    }
    val caoplaySigning = signingConfigs.findByName("caoplay")

    buildTypes {
        getByName("debug") {
            if (caoplaySigning != null) signingConfig = caoplaySigning
        }
        getByName("release") {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    // Só pelo FileProvider (compartilhar o APK baixado com o instalador do sistema).
    implementation("androidx.core:core:1.13.1")
}
