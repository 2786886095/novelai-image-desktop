package com.codex.novelai.novelai_mobile

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import android.provider.Settings
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.File
import java.net.InetSocketAddress
import java.net.Proxy
import java.net.ProxySelector
import java.net.URI
import java.nio.charset.Charset
import java.security.MessageDigest
import java.util.ArrayDeque
import java.util.UUID

class MainActivity : FlutterActivity() {
    companion object {
        private const val SAVE_RESCUE_DOCUMENT = 0x4E42
        private const val INCOMING_BACKUP_PENDING = "__incoming_backup_pending__"
        private const val MAX_PENDING_RELAY_LINKS = 16
    }

    private var pendingRescue: Pair<File, MethodChannel.Result>? = null
    private var rescueSaving = false

    private var composerFiles: ComposerFiles? = null
    private var officialMetadata: OfficialMetadataBridge? = null
    private val updateInstaller by lazy { VerifiedUpdateInstaller(this) }
    override fun onResume(){super.onResume();updateInstaller.resume()}
    @Deprecated("Used for the platform package installer result")
    override fun onActivityResult(requestCode: Int,resultCode: Int,data: Intent?) {
        if (requestCode == SAVE_RESCUE_DOCUMENT) {
            val pending = pendingRescue ?: return
            pendingRescue = null
            val (file, reply) = pending
            val uri = data?.data
            if (resultCode != Activity.RESULT_OK || uri?.scheme != "content") {
                reply.success(false)
                return
            }
            rescueSaving = true
            Thread {
                var verified = false
                try {
                    val hash = MessageDigest.getInstance("SHA-256")
                    var written = 0L
                    val buffer = ByteArray(64 * 1024)
                    val expectedSize = file.length()
                    val output = contentResolver.openOutputStream(uri, "wt")
                        ?: error("Rescue destination cannot be opened")
                    output.use { sink ->
                        file.inputStream().use { source ->
                            while (true) {
                                val n = source.read(buffer)
                                if (n < 0) break
                                sink.write(buffer, 0, n)
                                hash.update(buffer, 0, n)
                                written += n
                            }
                        }
                    }
                    check(written == expectedSize)
                    val expected = hash.digest()
                    val input = contentResolver.openInputStream(uri)
                        ?: error("Rescue destination cannot be checked")
                    input.use { source ->
                        var checked = 0L
                        while (true) {
                            val n = source.read(buffer)
                            if (n < 0) break
                            checked += n
                            check(checked <= written)
                            hash.update(buffer, 0, n)
                        }
                        check(checked == written && MessageDigest.isEqual(expected, hash.digest()))
                    }
                    verified = true
                } catch (_: Exception) {
                    // Only the newly created document may be removed; never touch app data.
                    runCatching { DocumentsContract.deleteDocument(contentResolver, uri) }
                } finally {
                    runOnUiThread {
                        rescueSaving = false
                        if (verified) reply.success(true)
                        else reply.error("rescue_save_failed", "Unable to verify the saved rescue archive.", null)
                    }
                }
            }.start()
            return
        }
        if(updateInstaller.result(requestCode))return
        super.onActivityResult(requestCode,resultCode,data)
    }
    private val completionAudio by lazy { CompletionAudio(this) }
    override fun onDestroy(){officialMetadata?.dispose();completionAudio.stop();super.onDestroy()}

    private var incomingBackupChannel: MethodChannel? = null
    private val pendingIncomingBackups = ArrayDeque<String>()
    private var incomingBackupCopiesInProgress = 0
    private var relayImportChannel: MethodChannel? = null
    private val pendingIncomingRelayLinks = ArrayDeque<String>()

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        // Offload oversized legacy SharedPreferences strings BEFORE super.configureFlutterEngine
        // registers LegacySharedPreferencesPlugin (which triggers Android's SharedPreferencesImpl
        // full-XML load immediately on attachment).
        LegacyPreferenceOffloader.installCrashLogger(filesDir)
        LegacyPreferenceOffloader.offloadIfNeeded(this)
        super.configureFlutterEngine(flutterEngine)
        officialMetadata = OfficialMetadataBridge(this, flutterEngine.dartExecutor.binaryMessenger)
        composerFiles = ComposerFiles(this, flutterEngine.dartExecutor.binaryMessenger)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "langbai.novelai/catalog_sqlite").setMethodCallHandler { call, result ->
            if (call.method == "libraryPath") result.success(File(applicationInfo.nativeLibraryDir, "libsqlite3.so").absolutePath)
            else result.notImplemented()
        }
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger,"langbai.novelai/app_update").setMethodCallHandler { call,result ->
            when(call.method) {
                "status" -> result.success(updateInstaller.status())
                "cancel" -> result.success(updateInstaller.cancel(call.argument<String>("id") ?: ""))
                "install" -> updateInstaller.install(call.argument<String>("filePath") ?: "",call.argument<String>("id") ?: "",call.argument<String>("version") ?: "") { value,error ->
                    if(error!=null)result.error("update_install",error.message,null) else result.success(value)
                }
                else -> result.notImplemented()
            }
        }
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger,"langbai.novelai/completion_sound").setMethodCallHandler { call,result ->
            when(call.method){
                "play" -> completionAudio.play(call.argument<String>("dataUrl")?:"",call.argument<Double>("volume")?:.5,result)
                "stop" -> {completionAudio.stop();result.success(null)}
                else -> result.notImplemented()
            }
        }


        MethodChannel(flutterEngine.dartExecutor.binaryMessenger,"langbai.novelai/local_agent")
            .setMethodCallHandler { call, result ->
                if(Build.VERSION.SDK_INT < 26){
                    if(call.method=="status")result.success(mapOf("supported" to false,"phase" to "unsupported"))
                    else result.error("unsupported","Local Agent requires Android 8+",null)
                    return@setMethodCallHandler
                }
                val agent=com.codex.novelai.novelai_mobile.agent.LocalAgentRuntime.get(this)
                try {
                    @Suppress("UNCHECKED_CAST") val args=(call.arguments as? Map<String,Any?>) ?: emptyMap()
                    when(call.method){
                        "status" -> result.success(agent.snapshot())
                        "backups" -> result.success(agent.backups())
                        "lockData","unlockData" -> Thread {
                            try {
                                val value=if(call.method=="lockData") agent.lockData() else {agent.unlockData(args["token"] as? String ?: "");null}
                                runOnUiThread {result.success(value)}
                            }catch(error:Exception){runOnUiThread {result.error("local_agent",error.message,null)}}
                        }.start()
                        "open" -> {startActivity(Intent(Intent.ACTION_VIEW,Uri.parse(agent.browserUrl())));result.success(null)}
                        "stop" -> {Thread {
                            val revision=agent.stop()
                            runOnUiThread {
                                if(args["handoff"]!=true)stopService(Intent(this,com.codex.novelai.novelai_mobile.agent.LocalAgentService::class.java))
                                result.success(mapOf("stopRevision" to revision))
                            }
                        }.start()}
                        "planDownload" -> Thread {
                            try {val value=agent.planDownload(args["kind"] as? String ?: "component",args["reinstall"]==true);runOnUiThread {result.success(value)}}
                            catch(error:Exception){runOnUiThread {result.error("local_agent",error.message,null)}}
                        }.start()
                        "check","prepare","confirm","start","backup","restore","uninstall" -> {
                            if(call.method!="check"){
                                val service=Intent(this,com.codex.novelai.novelai_mobile.agent.LocalAgentService::class.java)
                                    .putExtra("title",args["notificationTitle"] as? String)
                                    .putExtra("body",args["notificationBody"] as? String)
                                    .putExtra("stop",args["stopLabel"] as? String)
                                startForegroundService(service)
                            }
                            agent.command(call.method,args);result.success(null)
                        }
                        else -> result.notImplemented()
                    }
                }catch(error:Exception){result.error("local_agent",error.message,null)}
            }

        relayImportChannel = MethodChannel(
            flutterEngine.dartExecutor.binaryMessenger,
            "langbai.novelai/relay_import",
        ).also { channel ->
            channel.setMethodCallHandler { call, result ->
                when (call.method) {
                    "takeInitialRelayLinks" -> {
                        val links = ArrayList<String>(pendingIncomingRelayLinks.size)
                        while (pendingIncomingRelayLinks.isNotEmpty()) {
                            links.add(pendingIncomingRelayLinks.removeFirst())
                        }
                        result.success(links)
                    }
                    else -> result.notImplemented()
                }
            }
        }
        handleIncomingRelayIntent(intent, pushLive = false)

        incomingBackupChannel = MethodChannel(
            flutterEngine.dartExecutor.binaryMessenger,
            "langbai.novelai/incoming_backup",
        ).also { channel ->
            channel.setMethodCallHandler { call, result ->
                when (call.method) {
                    "takeInitialBackup" -> result.success(
                        if (pendingIncomingBackups.isNotEmpty()) {
                            pendingIncomingBackups.removeFirst()
                        } else if (incomingBackupCopiesInProgress > 0) {
                            INCOMING_BACKUP_PENDING
                        } else {
                            null
                        },
                    )
                    else -> result.notImplemented()
                }
            }
        }
        handleIncomingBackupIntent(intent)

        MethodChannel(
            flutterEngine.dartExecutor.binaryMessenger,
            "langbai.novelai/native_text",
            io.flutter.plugin.common.StandardMethodCodec.INSTANCE,
            flutterEngine.dartExecutor.binaryMessenger.makeBackgroundTaskQueue(),
        ).setMethodCallHandler { call, result ->
            when (call.method) {
                "decodeGbk" -> {
                    val bytes = call.arguments as? ByteArray
                    if (bytes == null) {
                        result.error("invalid_bytes", "GBK input is not a byte array", null)
                    } else {
                        try {
                            result.success(String(bytes, Charset.forName("GBK")))
                        } catch (error: Exception) {
                            result.error("gbk_decode_failed", error.message, null)
                        }
                    }
                }
                else -> result.notImplemented()
            }
        }

        // Lets the user store generated images in an arbitrary folder. On
        // Android 11+ that needs "All files access"; below 30 legacy storage
        // already grants broad write access.
        MethodChannel(
            flutterEngine.dartExecutor.binaryMessenger,
            "langbai.novelai/storage",
        ).setMethodCallHandler { call, result ->
            when (call.method) {
                // Raw, read-only rescue must not instantiate SharedPreferences.
                "legacyPreferencesDirectory" -> result.success(File(applicationInfo.dataDir, "shared_prefs").path)
                "prepareBackupPreferenceSnapshot" -> {
                    // Private temporary files; no Android SharedPreferences instance.
                    val stage = File(cacheDir, "backup-prefs-" + UUID.randomUUID())
                    Thread {
                        try {
                            check(stage.mkdir())
                            BackupPreferenceSnapshot.write(
                                File(applicationInfo.dataDir, "shared_prefs"),
                                File(filesDir, "private_kv"),
                                stage,
                            )
                            runOnUiThread { result.success(stage.path) }
                        } catch (_: Exception) {
                            stage.deleteRecursively()
                            runOnUiThread { result.error("backup_snapshot_failed", "Unable to read legacy backup data safely.", null) }
                        } catch (_: OutOfMemoryError) {
                            stage.deleteRecursively()
                            runOnUiThread { result.error("backup_snapshot_memory", "Legacy backup snapshot exceeded available memory.", null) }
                        }
                    }.start()
                }
                "discardBackupPreferenceSnapshot" -> {
                    val name = call.arguments as? String
                    if (name == null || !name.matches(Regex("backup-prefs-[a-f0-9-]{36}"))) {
                        result.error("invalid_backup_snapshot", "Invalid temporary backup reference.", null)
                    } else {
                        Thread {
                            val stage = File(cacheDir, name)
                            val removed = runCatching {
                                !stage.exists() || (stage.canonicalFile.parentFile == cacheDir.canonicalFile &&
                                    stage.canonicalFile.name == name && stage.deleteRecursively())
                            }.getOrDefault(false)
                            runOnUiThread { result.success(removed) }
                        }.start()
                    }
                }
                "saveRescueDocument" -> {
                    try {
                        check(pendingRescue == null && !rescueSaving)
                        val name = call.arguments as? String ?: error("Missing rescue name")
                        require(name.matches(Regex("studio-(recovery-[0-9]+[.]naisrescue|segmented-[0-9]+[.]naisparts)")))
                        val root = cacheDir.canonicalFile
                        val file = File(root, name).canonicalFile
                        require(file.parentFile == root && file.name == name && file.isFile)
                        pendingRescue = Pair(file, result)
                        try {
                            startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT)
                                .addCategory(Intent.CATEGORY_OPENABLE)
                                .setType("application/octet-stream")
                                .putExtra(Intent.EXTRA_TITLE, name), SAVE_RESCUE_DOCUMENT)
                        } catch (error: Exception) {
                            pendingRescue = null
                            throw error
                        }
                    } catch (_: Exception) {
                        result.error("rescue_picker_failed", "Unable to open the rescue save dialog.", null)
                    }
                }
                "storageDiagnostics" -> {
                    val sharedPrefs = File(applicationInfo.dataDir, "shared_prefs")
                    val xml = File(sharedPrefs, "FlutterSharedPreferences.xml")
                    val bak = File(sharedPrefs, "FlutterSharedPreferences.xml.bak")
                    val kvDir = File(filesDir, "private_kv")
                    val kvCount = kvDir.listFiles()?.count { it.isFile && it.name.endsWith(".val") } ?: 0
                    fun readBounded(file: File): String = runCatching {
                        if (!file.isFile) "" else file.readText().take(1500)
                    }.getOrDefault("")
                    result.success(mapOf(
                        "offloadError" to readBounded(File(filesDir, "last-storage-offload-error.txt")),
                        "lastCrash" to readBounded(File(filesDir, "last-native-crash.txt")),
                        "prefsXmlBytes" to if (xml.isFile) xml.length() else 0L,
                        "prefsBakBytes" to if (bak.isFile) bak.length() else 0L,
                        "privateKvCount" to kvCount,
                    ))
                }
                "unifiedStorageInfo" -> {
                    val control=java.io.File(filesDir,"unified-storage.json")
                    val active=if(control.isFile)org.json.JSONObject(control.readText()).optString("root") else ""
                    val name=if(packageName.endsWith(".agenttest"))"LangbaiStudio-Test" else "LangbaiStudio"
                    result.success(mapOf(
                        "target" to java.io.File(Environment.getExternalStorageDirectory(),name).absolutePath,
                        "activeRoot" to active,
                        "agentRoot" to java.io.File(filesDir,"TavernAgent").absolutePath,
                        "privateKvRoot" to java.io.File(filesDir,"private_kv").absolutePath,
                        "availableBytes" to Environment.getExternalStorageDirectory().usableSpace,
                    ))
                }
                "deactivateUnifiedStorage" -> {
                    try {
                        val control=java.io.File(filesDir,"unified-storage.json")
                        if(control.isFile)check(control.renameTo(java.io.File(filesDir,"unified-storage-previous-${System.currentTimeMillis()}.json")))
                        result.success(null)
                    }catch(error:Exception){result.error("storage_rollback",error.message,null)}
                }
                "activateUnifiedStorage" -> {
                    try {
                        check(Build.VERSION.SDK_INT<30||Environment.isExternalStorageManager()) {"Storage permission required"}
                        val name=if(packageName.endsWith(".agenttest"))"LangbaiStudio-Test" else "LangbaiStudio"
                        val target=java.io.File(Environment.getExternalStorageDirectory(),name).canonicalFile
                        check(call.argument<String>("root")==target.path) {"Unexpected storage root"}
                        val manifest=java.io.File(target,"storage-manifest.json")
                        check(manifest.isFile&&org.json.JSONObject(manifest.readText()).getInt("format")==1) {"Verified migration required"}
                        com.codex.novelai.novelai_mobile.agent.AgentFiles.atomicText(java.io.File(filesDir,"unified-storage.json").toPath(),org.json.JSONObject().put("root",target.path).toString())
                        result.success(null)
                    }catch(error:Exception){result.error("storage_activation",error.message,null)}
                }
                "isExternalStorageManager" -> {
                    val granted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                        Environment.isExternalStorageManager()
                    } else {
                        true
                    }
                    result.success(granted)
                }
                "requestExternalStorageManager" -> {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R &&
                        !Environment.isExternalStorageManager()
                    ) {
                        try {
                            startActivity(
                                Intent(
                                    Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION,
                                    Uri.parse("package:$packageName"),
                                ),
                            )
                        } catch (error: Exception) {
                            try {
                                startActivity(
                                    Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION),
                                )
                            } catch (ignored: Exception) {
                                // No settings activity available — nothing to open.
                            }
                        }
                    }
                    result.success(null)
                }
                else -> result.notImplemented()
            }
        }

        MethodChannel(
            flutterEngine.dartExecutor.binaryMessenger,
            "langbai.novelai/network",
            io.flutter.plugin.common.StandardMethodCodec.INSTANCE,
            flutterEngine.dartExecutor.binaryMessenger.makeBackgroundTaskQueue(),
        ).setMethodCallHandler { call, result ->
            when (call.method) {
                "resolveProxy" -> {
                    val target = call.arguments as? String ?: "https://api.novelai.net"
                    try {
                        val proxy = ProxySelector.getDefault()
                            ?.select(URI(target))
                            ?.firstOrNull() // Respect the system's first choice (including DIRECT).
                        val address = proxy?.address() as? InetSocketAddress
                        if (proxy == null || address == null) {
                            result.success("")
                        } else {
                            val scheme = if (proxy.type() == Proxy.Type.SOCKS) "socks5" else "http"
                            val host = if (address.hostString.contains(":")) "[${address.hostString}]" else address.hostString
                            result.success("$scheme://$host:${address.port}")
                        }
                    } catch (error: Exception) {
                        result.success("")
                    }
                }
                else -> result.notImplemented()
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (!handleIncomingRelayIntent(intent, pushLive = true)) {
            handleIncomingBackupIntent(intent)
        }
    }

    private fun handleIncomingRelayIntent(sourceIntent: Intent?, pushLive: Boolean): Boolean {
        val source = sourceIntent ?: return false
        if (source.action != Intent.ACTION_VIEW) return false
        val uri = source.data ?: return false
        if (!"langbai-novelai".equals(uri.scheme, ignoreCase = true)) return false
        val rawUri = source.dataString ?: uri.toString()
        clearConsumedIncomingIntent(source)
        if (source === intent) {
            setIntent(Intent())
        }
        if (pendingIncomingRelayLinks.size < MAX_PENDING_RELAY_LINKS &&
            !pendingIncomingRelayLinks.contains(rawUri)
        ) {
            pendingIncomingRelayLinks.addLast(rawUri)
        }
        if (pushLive) {
            relayImportChannel?.invokeMethod(
                "relayLinkReceived",
                rawUri,
                object : MethodChannel.Result {
                    override fun success(result: Any?) {
                        if (result == true) {
                            pendingIncomingRelayLinks.remove(rawUri)
                        }
                    }

                    override fun error(
                        errorCode: String,
                        errorMessage: String?,
                        errorDetails: Any?,
                    ) = Unit

                    override fun notImplemented() = Unit
                },
            )
        }
        return true
    }

    private fun handleIncomingBackupIntent(sourceIntent: Intent?) {
        val source = sourceIntent ?: return
        val uri = incomingBackupUri(source) ?: return
        val providedMimeType = source.type
        clearConsumedIncomingIntent(source)
        incomingBackupCopiesInProgress++
        Thread {
            val path = try {
                val originalName = displayName(uri)
                if (isBackupCandidate(providedMimeType, uri, originalName)) {
                    copyIncomingBackup(uri, originalName)
                } else {
                    null
                }
            } catch (_: Exception) {
                null
            }
            runOnUiThread {
                incomingBackupCopiesInProgress =
                    (incomingBackupCopiesInProgress - 1).coerceAtLeast(0)
                if (path == null) {
                    incomingBackupChannel?.invokeMethod("backupReceiveFinished", null)
                    return@runOnUiThread
                }
                pendingIncomingBackups.addLast(path)
                incomingBackupChannel?.invokeMethod(
                    "backupReceived",
                    path,
                    object : MethodChannel.Result {
                        override fun success(result: Any?) {
                            pendingIncomingBackups.remove(path)
                        }

                        override fun error(
                            errorCode: String,
                            errorMessage: String?,
                            errorDetails: Any?,
                        ) = Unit

                        override fun notImplemented() = Unit
                    },
                )
            }
        }.start()
    }

    private fun incomingBackupUri(source: Intent): Uri? {
        return when (source.action) {
            Intent.ACTION_VIEW -> source.data?.takeUnless {
                "langbai-novelai".equals(it.scheme, ignoreCase = true)
            }
            Intent.ACTION_SEND -> streamUri(source)
                ?: source.clipData?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.uri
            Intent.ACTION_SEND_MULTIPLE -> streamUris(source).firstOrNull()
                ?: source.clipData?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.uri
            else -> null
        }
    }

    @Suppress("DEPRECATION")
    private fun streamUri(source: Intent): Uri? {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            source.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
        } else {
            source.getParcelableExtra(Intent.EXTRA_STREAM) as? Uri
        }
    }

    @Suppress("DEPRECATION")
    private fun streamUris(source: Intent): List<Uri> {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            source.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java)
                ?: emptyList()
        } else {
            source.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)
                ?: emptyList()
        }
    }

    private fun displayName(uri: Uri): String? {
        if (uri.scheme == "content") {
            contentResolver.query(
                uri,
                arrayOf(OpenableColumns.DISPLAY_NAME),
                null,
                null,
                null,
            )?.use { cursor ->
                val index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (index >= 0 && cursor.moveToFirst()) {
                    return cursor.getString(index)
                }
            }
        }
        return uri.lastPathSegment
    }

    private fun isBackupCandidate(mimeType: String?, uri: Uri, originalName: String?): Boolean {
        val name = originalName?.lowercase().orEmpty()
        if (listOf(".naisbackup", ".zip", ".naisparts", ".naisrescue").any { name.endsWith(it) }) return true
        return when ((mimeType ?: contentResolver.getType(uri)).orEmpty().lowercase()) {
            "application/x-naisbackup",
            "application/zip",
            "application/x-zip-compressed",
            "application/octet-stream" -> true
            else -> false
        }
    }

    private fun copyIncomingBackup(uri: Uri, originalName: String?): String? {
        val directory = File(cacheDir, "incoming-backups")
        if (!directory.exists() && !directory.mkdirs()) return null
        val rawName = originalName
            ?.substringAfterLast('/')
            ?.replace(Regex("[^A-Za-z0-9._ -]"), "_")
            ?.trim('.', ' ')
            ?.takeIf { it.isNotEmpty() }
            ?: "shared-backup.naisbackup"
        val extension = listOf(".zip", ".naisparts", ".naisrescue")
            .firstOrNull { rawName.lowercase().endsWith(it) } ?: ".naisbackup"
        val stem = rawName.substringBeforeLast('.').ifBlank { "shared-backup" }.take(80)
        val target = File(
            directory,
            "$stem-${System.currentTimeMillis()}-${UUID.randomUUID().toString().take(8)}$extension",
        )
        try {
            val input = when (uri.scheme) {
                "file" -> uri.path?.let { File(it).inputStream() }
                else -> contentResolver.openInputStream(uri)
            } ?: return null
            input.use { source ->
                target.outputStream().use { destination ->
                    source.copyTo(destination)
                }
            }
            return target.absolutePath
        } catch (error: Exception) {
            target.delete()
            throw error
        }
    }

    private fun clearConsumedIncomingIntent(source: Intent) {
        source.action = null
        source.data = null
        source.clipData = null
        source.removeExtra(Intent.EXTRA_STREAM)
    }
}
