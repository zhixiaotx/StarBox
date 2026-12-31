package com.starbox.toolbox

import android.Manifest
import android.content.ClipData
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.provider.MediaStore
import android.view.WindowManager
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import kotlin.math.log10
import kotlin.math.sqrt

class MainActivity : FlutterActivity(), SensorEventListener {
    private var channel: MethodChannel? = null
    private var sensorManager: SensorManager? = null
    private var activeSensorType: String = ""
    private var audioRecord: AudioRecord? = null
    private var decibelThread: Thread? = null
    @Volatile
    private var decibelRunning: Boolean = false
    private var pendingAudioResult: MethodChannel.Result? = null
    private var pendingFlashResult: MethodChannel.Result? = null
    private var pendingFlashOn: Boolean = false
    private var lastSharedText: String = ""
    private val mainHandler = Handler(Looper.getMainLooper())

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        sensorManager = getSystemService(Context.SENSOR_SERVICE) as? SensorManager
        captureShareIntent(intent)
        channel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, CHANNEL).also { ch ->
            ch.setMethodCallHandler { call, result ->
                try {
                    handle(call, result)
                } catch (e: Exception) {
                    result.error("native_error", e.message ?: e.toString(), null)
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        captureShareIntent(intent)
        val text = lastSharedText
        if (text.isNotEmpty()) {
            channel?.invokeMethod("event", mapOf("type" to "share", "data" to mapOf("text" to text)))
        }
    }

    override fun onDestroy() {
        stopDecibelInternal()
        sensorManager?.unregisterListener(this)
        super.onDestroy()
    }

    private fun captureShareIntent(intent: Intent?) {
        if (intent == null) return
        if (intent.action == Intent.ACTION_SEND) {
            val text = intent.getStringExtra(Intent.EXTRA_TEXT)
            if (!text.isNullOrEmpty()) lastSharedText = text
        }
    }

    private fun str(args: Map<*, *>?, key: String, fallback: String = ""): String {
        return args?.get(key)?.toString() ?: fallback
    }

    private fun handle(call: MethodCall, result: MethodChannel.Result) {
        val args = call.arguments as? Map<*, *>
        when (call.method) {
            "deviceInfo" -> {
                val dm = resources.displayMetrics
                result.success(mapOf(
                    "brand" to Build.BRAND,
                    "manufacturer" to Build.MANUFACTURER,
                    "model" to Build.MODEL,
                    "platform" to "android",
                    "sdk" to Build.VERSION.SDK_INT,
                    "release" to Build.VERSION.RELEASE,
                    "screen" to mapOf(
                        "width" to dm.widthPixels,
                        "height" to dm.heightPixels,
                        "density" to dm.density
                    )
                ))
            }
            "vibrate" -> {
                val ms = ((args?.get("ms") as? Number)?.toLong() ?: 30L).coerceIn(1L, 3000L)
                val vibrator = getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
                if (vibrator != null) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        vibrator.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE))
                    } else {
                        @Suppress("DEPRECATION")
                        vibrator.vibrate(ms)
                    }
                    result.success(true)
                } else {
                    result.success(false)
                }
            }
            "keepScreenOn" -> {
                val on = args?.get("on") == true
                runOnUiThread {
                    if (on) {
                        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                    } else {
                        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                    }
                }
                result.success(true)
            }
            "brightness" -> {
                val v = (args?.get("value") as? Number)?.toFloat() ?: -1f
                runOnUiThread {
                    val attrs = window.attributes
                    attrs.screenBrightness = if (v < 0f) {
                        WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE
                    } else {
                        v.coerceIn(0.01f, 1f)
                    }
                    window.attributes = attrs
                }
                result.success(true)
            }
            "flashlight" -> {
                val on = args?.get("on") == true
                if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                    pendingFlashResult = result
                    pendingFlashOn = on
                    ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.CAMERA), REQ_CAMERA)
                } else {
                    result.success(setTorch(on))
                }
            }
            "openUrl" -> {
                val url = str(args, "url")
                if (url.isEmpty()) {
                    result.success(false)
                    return
                }
                try {
                    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    startActivity(intent)
                    result.success(true)
                } catch (e: Exception) {
                    result.success(false)
                }
            }
            "share" -> {
                val text = str(args, "text")
                val url = str(args, "url")
                val title = str(args, "title")
                val filePath = str(args, "filePath")
                val file = if (filePath.isNotEmpty()) File(filePath) else null
                val body = when {
                    text.isNotEmpty() -> if (url.isNotEmpty() && !text.contains(url)) "$text $url" else text
                    url.isNotEmpty() -> url
                    else -> title
                }
                if (file == null && body.isEmpty()) {
                    result.success(false)
                    return
                }
                try {
                    val send = Intent(Intent.ACTION_SEND)
                    if (file != null && file.exists()) {
                        val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", file)
                        val ext = file.extension.lowercase()
                        val mime = android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext)
                            ?: "application/octet-stream"
                        send.type = mime
                        send.putExtra(Intent.EXTRA_STREAM, uri)
                        send.clipData = ClipData.newUri(contentResolver, file.name, uri)
                        send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    } else {
                        send.type = "text/plain"
                    }
                    if (body.isNotEmpty()) send.putExtra(Intent.EXTRA_TEXT, body)
                    if (title.isNotEmpty()) send.putExtra(Intent.EXTRA_SUBJECT, title)
                    startActivity(Intent.createChooser(send, title.ifEmpty { "分享" }).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                    result.success(true)
                } catch (e: Exception) {
                    result.success(false)
                }
            }
            "installedApps" -> {
                Thread {
                    val list = ArrayList<Map<String, Any>>()
                    try {
                        val pm = packageManager
                        for (app in pm.getInstalledApplications(PackageManager.GET_META_DATA)) {
                            try {
                                val pkg = app.packageName
                                val pInfo = pm.getPackageInfo(pkg, 0)
                                val src = File(app.sourceDir)
                                val versionCode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                                    pInfo.longVersionCode
                                } else {
                                    @Suppress("DEPRECATION")
                                    val vc = pInfo.versionCode
                                    vc.toLong()
                                }
                                list.add(mapOf(
                                    "name" to pm.getApplicationLabel(app).toString(),
                                    "packageName" to pkg,
                                    "versionName" to (pInfo.versionName ?: ""),
                                    "versionCode" to versionCode,
                                    "isSystem" to ((app.flags and ApplicationInfo.FLAG_SYSTEM) != 0),
                                    "sizeBytes" to src.length(),
                                    "apkPath" to app.sourceDir
                                ))
                            } catch (_: Exception) {
                            }
                        }
                    } catch (_: Exception) {
                    }
                    mainHandler.post { result.success(list) }
                }.start()
            }
            "extractApk" -> {
                val pkg = str(args, "packageName")
                Thread {
                    try {
                        val appInfo = packageManager.getApplicationInfo(pkg, 0)
                        val pInfo = packageManager.getPackageInfo(pkg, 0)
                        val label = packageManager.getApplicationLabel(appInfo).toString().replace(Regex("[\\\\/:*?\"<>|]"), "_")
                        val version = pInfo.versionName ?: "1.0"
                        val dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: filesDir
                        if (!dir.exists()) dir.mkdirs()
                        val outFile = File(dir, "${label}_${version}.apk")
                        FileInputStream(appInfo.sourceDir).use { input ->
                            FileOutputStream(outFile).use { output ->
                                input.copyTo(output)
                            }
                        }
                        mainHandler.post {
                            result.success(mapOf(
                                "ok" to true,
                                "path" to outFile.absolutePath,
                                "filename" to outFile.name
                            ))
                        }
                    } catch (e: Exception) {
                        mainHandler.post { result.error("extract_apk_failed", e.message, null) }
                    }
                }.start()
            }
            "saveToGallery" -> {
                val filePath = str(args, "filePath")
                val filename = str(args, "filename", File(filePath).name)
                val mime = str(args, "mimeType", "application/octet-stream")
                Thread {
                    try {
                        val src = File(filePath)
                        if (!src.exists()) {
                            mainHandler.post { result.success(mapOf("ok" to false, "error" to "file_not_found")) }
                            return@Thread
                        }
                        val saved = saveFileToMedia(src, filename, mime)
                        mainHandler.post { result.success(saved) }
                    } catch (e: Exception) {
                        mainHandler.post { result.success(mapOf("ok" to false, "error" to (e.message ?: "save_failed"))) }
                    }
                }.start()
            }
            "sensorStart" -> {
                val type = str(args, "type", "orientation")
                result.success(startSensor(type))
            }
            "sensorStop" -> {
                sensorManager?.unregisterListener(this)
                activeSensorType = ""
                result.success(true)
            }
            "decibelStart" -> {
                if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                    pendingAudioResult = result
                    ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.RECORD_AUDIO), REQ_AUDIO)
                } else {
                    result.success(startDecibel())
                }
            }
            "decibelStop" -> {
                stopDecibelInternal()
                result.success(true)
            }
            "getSharedText" -> {
                val text = lastSharedText
                lastSharedText = ""
                result.success(text)
            }
            "consumeSharedText" -> {
                val text = lastSharedText
                lastSharedText = ""
                result.success(text)
            }
            "closeSelf" -> {
                finish()
                result.success(true)
            }
            "minimize" -> {
                moveTaskToBack(true)
                result.success(true)
            }
            "setFullscreen" -> {
                val on = args?.get("on") == true
                runOnUiThread {
                    @Suppress("DEPRECATION")
                    window.decorView.systemUiVisibility = if (on) {
                        0x00000004 or 0x00000100 or 0x00000200
                    } else {
                        0
                    }
                }
                result.success(true)
            }
            "showTaskSwitcher" -> {
                try {
                    val home = Intent(Intent.ACTION_MAIN)
                    home.addCategory(Intent.CATEGORY_HOME)
                    home.flags = Intent.FLAG_ACTIVITY_NEW_TASK
                    startActivity(home)
                } catch (_: Exception) {
                }
                result.success(true)
            }
            else -> result.notImplemented()
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQ_AUDIO) {
            val granted = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
            val pending = pendingAudioResult
            pendingAudioResult = null
            if (pending != null) {
                pending.success(if (granted) startDecibel() else false)
            }
        } else if (requestCode == REQ_CAMERA) {
            val granted = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
            val pending = pendingFlashResult
            pendingFlashResult = null
            if (pending != null) {
                pending.success(granted && setTorch(pendingFlashOn))
            }
        }
    }

    private fun setTorch(on: Boolean): Boolean {
        return try {
            val cm = getSystemService(Context.CAMERA_SERVICE) as CameraManager
            var target: String? = null
            for (id in cm.cameraIdList) {
                val ch = cm.getCameraCharacteristics(id)
                if (ch.get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true) {
                    target = id
                    break
                }
            }
            if (target == null) return false
            cm.setTorchMode(target, on)
            true
        } catch (e: Exception) {
            false
        }
    }

    private fun saveFileToMedia(src: File, filename: String, mime: String): Map<String, Any> {
        val dirName = "星匣工具箱"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val resolver = contentResolver
            val isImage = mime.startsWith("image/")
            val isVideo = mime.startsWith("video/")
            val isAudio = mime.startsWith("audio/")
            val collection = when {
                isImage -> MediaStore.Images.Media.EXTERNAL_CONTENT_URI
                isVideo -> MediaStore.Video.Media.EXTERNAL_CONTENT_URI
                isAudio -> MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
                else -> MediaStore.Downloads.EXTERNAL_CONTENT_URI
            }
            val relative = when {
                isImage -> "${Environment.DIRECTORY_PICTURES}/$dirName"
                isVideo -> "${Environment.DIRECTORY_MOVIES}/$dirName"
                isAudio -> "${Environment.DIRECTORY_MUSIC}/$dirName"
                else -> "${Environment.DIRECTORY_DOWNLOADS}/$dirName"
            }
            val values = ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, filename)
                put(MediaStore.MediaColumns.MIME_TYPE, mime)
                put(MediaStore.MediaColumns.RELATIVE_PATH, relative)
                put(MediaStore.MediaColumns.IS_PENDING, 1)
            }
            val uri = resolver.insert(collection, values) ?: return mapOf("ok" to false, "error" to "insert_failed")
            try {
                resolver.openOutputStream(uri)?.use { out ->
                    FileInputStream(src).use { input -> input.copyTo(out) }
                }
                val done = ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }
                resolver.update(uri, done, null, null)
                return mapOf(
                    "ok" to true,
                    "contentUri" to uri.toString(),
                    "publicPath" to "$relative/$filename",
                    "location" to "$relative/$filename",
                    "savedToGallery" to true
                )
            } catch (e: Exception) {
                try { resolver.delete(uri, null, null) } catch (_: Exception) {}
                return mapOf("ok" to false, "error" to (e.message ?: "write_failed"))
            }
        }
        @Suppress("DEPRECATION")
        val base = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
        val folder = File(base, dirName)
        if (!folder.exists()) folder.mkdirs()
        val outFile = File(folder, filename)
        FileInputStream(src).use { input ->
            FileOutputStream(outFile).use { output -> input.copyTo(output) }
        }
        MediaScannerConnection.scanFile(this, arrayOf(outFile.absolutePath), arrayOf(mime), null)
        return mapOf(
            "ok" to true,
            "publicPath" to outFile.absolutePath,
            "location" to outFile.absolutePath,
            "savedToGallery" to true
        )
    }

    private fun startSensor(type: String): Boolean {
        val sm = sensorManager ?: return false
        sm.unregisterListener(this)
        val sensor = when (type) {
            "motion" -> sm.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
            else -> sm.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR) ?: sm.getDefaultSensor(Sensor.TYPE_ORIENTATION)
        } ?: return false
        activeSensorType = type
        return sm.registerListener(this, sensor, SensorManager.SENSOR_DELAY_UI)
    }

    override fun onSensorChanged(event: SensorEvent?) {
        if (event == null) return
        val ch = channel ?: return
        if (activeSensorType == "motion" && event.sensor.type == Sensor.TYPE_ACCELEROMETER) {
            val data = mapOf(
                "type" to "motion",
                "x" to event.values[0],
                "y" to event.values[1],
                "z" to event.values[2]
            )
            ch.invokeMethod("event", mapOf("type" to "sensor", "data" to data))
            return
        }
        if (event.sensor.type == Sensor.TYPE_ROTATION_VECTOR) {
            val rm = FloatArray(9)
            val ori = FloatArray(3)
            SensorManager.getRotationMatrixFromVector(rm, event.values)
            SensorManager.getOrientation(rm, ori)
            val azimuth = Math.toDegrees(ori[0].toDouble())
            val pitch = Math.toDegrees(ori[1].toDouble())
            val roll = Math.toDegrees(ori[2].toDouble())
            val heading = ((360.0 - azimuth) % 360.0 + 360.0) % 360.0
            val data = mapOf(
                "type" to "orientation",
                "alpha" to azimuth,
                "beta" to pitch,
                "gamma" to roll,
                "heading" to heading
            )
            ch.invokeMethod("event", mapOf("type" to "sensor", "data" to data))
        } else if (event.sensor.type == Sensor.TYPE_ORIENTATION) {
            val azimuth = event.values[0].toDouble()
            val heading = ((360.0 - azimuth) % 360.0 + 360.0) % 360.0
            val data = mapOf(
                "type" to "orientation",
                "alpha" to azimuth,
                "beta" to event.values[1].toDouble(),
                "gamma" to event.values[2].toDouble(),
                "heading" to heading
            )
            ch.invokeMethod("event", mapOf("type" to "sensor", "data" to data))
        }
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}

    private fun startDecibel(): Boolean {
        stopDecibelInternal()
        return try {
            val minBuf = AudioRecord.getMinBufferSize(
                16000,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT
            )
            if (minBuf <= 0) return false
            val rec = AudioRecord(
                MediaRecorder.AudioSource.MIC,
                16000,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT,
                maxOf(minBuf, 3200)
            )
            if (rec.state != AudioRecord.STATE_INITIALIZED) return false
            rec.startRecording()
            audioRecord = rec
            decibelRunning = true
            val ch = channel
            decibelThread = Thread {
                val buf = ShortArray(1600)
                while (decibelRunning) {
                    val read = try { rec.read(buf, 0, buf.size) } catch (_: Exception) { -1 }
                    if (read > 0) {
                        var sum = 0.0
                        for (i in 0 until read) {
                            val v = buf[i].toDouble() / 32768.0
                            sum += v * v
                        }
                        val rms = sqrt(sum / read)
                        val db = (20.0 * log10(if (rms < 1e-8) 1e-8 else rms) + 94.0).coerceIn(0.0, 130.0)
                        mainHandler.post {
                            ch?.invokeMethod("event", mapOf(
                                "type" to "decibel",
                                "data" to mapOf("db" to db, "wave" to emptyList<Double>())
                            ))
                        }
                    } else if (read < 0) {
                        break
                    }
                    try { Thread.sleep(80) } catch (_: InterruptedException) { break }
                }
            }
            decibelThread?.start()
            true
        } catch (e: Exception) {
            stopDecibelInternal()
            false
        }
    }

    private fun stopDecibelInternal() {
        decibelRunning = false
        val rec = audioRecord
        audioRecord = null
        if (rec != null) {
            try { rec.stop() } catch (_: Exception) {}
            try { rec.release() } catch (_: Exception) {}
        }
        try { decibelThread?.interrupt() } catch (_: Exception) {}
        decibelThread = null
    }

    companion object {
        private const val CHANNEL = "com.starbox.toolbox/native"
        private const val REQ_AUDIO = 7101
        private const val REQ_CAMERA = 7102
    }
}
