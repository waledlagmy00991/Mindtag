package com.waleed001700.mobilestudent.reader

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import java.io.File
import java.io.FileOutputStream
import java.nio.FloatBuffer
import java.nio.LongBuffer
import java.util.concurrent.Executors
import kotlin.math.abs
import kotlin.math.min

/**
 * On-device neural TTS bridge (tiny-voca Arabic/English code-switching
 * acoustic model + libtashkeel diacritizer, both ONNX, fully offline).
 *
 * The TypeScript frontend phonemizes text -> token/stress ids; this
 * module only runs the two ONNX sessions and writes a WAV file.
 * Model/data assets ship in android assets under mindtag-tts/ and are
 * copied once to filesDir (ONNX Runtime needs real file paths).
 */
class MindtagTtsModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "MindtagTts"

    private val executor = Executors.newSingleThreadExecutor()
    private var env: OrtEnvironment? = null
    private var acoustic: OrtSession? = null
    private var diacritizer: OrtSession? = null

    private fun assetsDir(): File = File(reactContext.filesDir, "mindtag-tts")

    @ReactMethod
    fun ensureAssets(promise: Promise) {
        executor.execute {
            try {
                val dest = assetsDir()
                val versionFile = File(dest, ".assets-version")
                if (!versionFile.exists() || versionFile.readText().trim() != ASSETS_VERSION) {
                    copyAssetTree("mindtag-tts", dest)
                    versionFile.writeText(ASSETS_VERSION)
                }
                promise.resolve(dest.absolutePath)
            } catch (e: Exception) {
                promise.reject("TTS_ASSETS", e.message, e)
            }
        }
    }

    private fun copyAssetTree(assetPath: String, dest: File) {
        val children = reactContext.assets.list(assetPath) ?: emptyArray()
        if (children.isEmpty()) {
            dest.parentFile?.mkdirs()
            reactContext.assets.open(assetPath).use { input ->
                FileOutputStream(dest).use { output -> input.copyTo(output, 64 * 1024) }
            }
            return
        }
        dest.mkdirs()
        for (child in children) {
            copyAssetTree("$assetPath/$child", File(dest, child))
        }
    }

    @ReactMethod
    fun init(promise: Promise) {
        executor.execute {
            try {
                if (acoustic == null || diacritizer == null) {
                    val dir = assetsDir()
                    val environment = OrtEnvironment.getEnvironment()
                    env = environment
                    val options = OrtSession.SessionOptions().apply {
                        setIntraOpNumThreads(2)
                        setInterOpNumThreads(1)
                        setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT)
                    }
                    acoustic = environment.createSession(File(dir, "model.onnx").absolutePath, options)
                    diacritizer = environment.createSession(File(dir, "libtashkeel.onnx").absolutePath, options)
                }
                promise.resolve(true)
            } catch (e: Exception) {
                promise.reject("TTS_INIT", e.message, e)
            }
        }
    }

    /** libtashkeel: char/hint ids -> predicted diacritic class per char. */
    @ReactMethod
    fun diacritize(charIds: ReadableArray, hintIds: ReadableArray, promise: Promise) {
        executor.execute {
            try {
                val session = diacritizer ?: throw IllegalStateException("TTS not initialised")
                val environment = env ?: OrtEnvironment.getEnvironment()
                val n = charIds.size()
                val chars = LongArray(n) { charIds.getInt(it).toLong() }
                val hints = LongArray(n) { hintIds.getInt(it).toLong() }
                val shape = longArrayOf(1, n.toLong())
                OnnxTensor.createTensor(environment, LongBuffer.wrap(chars), shape).use { charTensor ->
                    OnnxTensor.createTensor(environment, LongBuffer.wrap(hints), shape).use { hintTensor ->
                        OnnxTensor.createTensor(
                            environment,
                            LongBuffer.wrap(longArrayOf(n.toLong())),
                            longArrayOf(1)
                        ).use { lenTensor ->
                            session.run(
                                mapOf(
                                    "char_inputs" to charTensor,
                                    "diac_inputs" to hintTensor,
                                    "input_lengths" to lenTensor
                                )
                            ).use { result ->
                                @Suppress("UNCHECKED_CAST")
                                val pred = (result[0].value as Array<LongArray>)[0]
                                val out = Arguments.createArray()
                                for (value in pred) out.pushInt(value.toInt())
                                promise.resolve(out)
                            }
                        }
                    }
                }
            } catch (e: Exception) {
                promise.reject("TTS_DIACRITIZE", e.message, e)
            }
        }
    }

    /**
     * Acoustic model: token/stress ids -> 24 kHz mono WAV at outPath.
     * Gain-normalises (model output is quiet, peak ~0.15-0.25).
     */
    @ReactMethod
    fun synthesize(
        tokens: ReadableArray,
        stress: ReadableArray,
        voice: Int,
        speed: Double,
        outPath: String,
        promise: Promise
    ) {
        executor.execute {
            try {
                val session = acoustic ?: throw IllegalStateException("TTS not initialised")
                val environment = env ?: OrtEnvironment.getEnvironment()
                val n = tokens.size()
                val tokenIds = LongArray(n) { tokens.getInt(it).toLong() }
                val stressIds = LongArray(n) { stress.getInt(it).toLong() }
                val shape = longArrayOf(1, n.toLong())

                fun longTensor(values: LongArray, dims: LongArray): OnnxTensor =
                    OnnxTensor.createTensor(environment, LongBuffer.wrap(values), dims)

                fun floatTensor(value: Float): OnnxTensor =
                    OnnxTensor.createTensor(environment, FloatBuffer.wrap(floatArrayOf(value)), longArrayOf(1))

                val tensors = listOf(
                    longTensor(tokenIds, shape),
                    longTensor(stressIds, shape),
                    longTensor(longArrayOf(voice.toLong()), longArrayOf(1)),
                    floatTensor(speed.toFloat()),
                    floatTensor(0f),
                    floatTensor(1f)
                )
                try {
                    val inputs = mapOf(
                        "tokens" to tensors[0],
                        "stress" to tensors[1],
                        "voice" to tensors[2],
                        "speed" to tensors[3],
                        "pitch_shift" to tensors[4],
                        "pitch_range" to tensors[5]
                    )
                    session.run(inputs).use { result ->
                        @Suppress("UNCHECKED_CAST")
                        val audio = (result[0].value as Array<FloatArray>)[0]
                        writeWav(File(outPath), audio, SAMPLE_RATE)
                        val map = Arguments.createMap()
                        map.putString("path", outPath)
                        map.putInt("durationMs", (audio.size * 1000L / SAMPLE_RATE).toInt())
                        promise.resolve(map)
                    }
                } finally {
                    tensors.forEach { it.close() }
                }
            } catch (e: Exception) {
                promise.reject("TTS_SYNTHESIZE", e.message, e)
            }
        }
    }

    private fun writeWav(file: File, samples: FloatArray, sampleRate: Int) {
        file.parentFile?.mkdirs()
        var peak = 0f
        for (s in samples) peak = maxOf(peak, abs(s))
        val gain = if (peak > 0.01f) min(0.89f / peak, 4f) else 1f
        val dataSize = samples.size * 2
        FileOutputStream(file).buffered().use { out ->
            fun writeIntLE(v: Int) {
                out.write(v and 0xff); out.write((v shr 8) and 0xff)
                out.write((v shr 16) and 0xff); out.write((v shr 24) and 0xff)
            }
            fun writeShortLE(v: Int) {
                out.write(v and 0xff); out.write((v shr 8) and 0xff)
            }
            out.write("RIFF".toByteArray()); writeIntLE(36 + dataSize)
            out.write("WAVE".toByteArray())
            out.write("fmt ".toByteArray()); writeIntLE(16)
            writeShortLE(1); writeShortLE(1) // PCM, mono
            writeIntLE(sampleRate); writeIntLE(sampleRate * 2)
            writeShortLE(2); writeShortLE(16)
            out.write("data".toByteArray()); writeIntLE(dataSize)
            val buffer = ByteArray(8192)
            var pos = 0
            for (s in samples) {
                val v = (s * gain).coerceIn(-1f, 1f)
                val pcm = (v * 32767f).toInt()
                buffer[pos++] = (pcm and 0xff).toByte()
                buffer[pos++] = ((pcm shr 8) and 0xff).toByte()
                if (pos == buffer.size) {
                    out.write(buffer); pos = 0
                }
            }
            if (pos > 0) out.write(buffer, 0, pos)
        }
    }

    companion object {
        private const val SAMPLE_RATE = 24000
        private const val ASSETS_VERSION = "tinyvoca-arcs-libtashkeel-v1"
    }
}
