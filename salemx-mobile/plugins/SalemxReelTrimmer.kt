package com.salemx.music

import android.net.Uri
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.uimanager.ViewManager
import androidx.media3.common.MediaItem
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import com.facebook.react.bridge.ReadableArray
import java.io.File

class SalemxReelTrimmer(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName() = "SalemxReelTrimmer"
  private var busy = false

  @ReactMethod
  fun trim(uri: String, startMs: Double, endMs: Double, promise: Promise) {
    if (!startMs.isFinite() || !endMs.isFinite() || startMs < 0 || endMs <= startMs || endMs - startMs > 180000) {
      promise.reject("INVALID_TRIM", "Invalid Reel trim range")
      return
    }
    reactApplicationContext.runOnUiQueueThread {
      if (busy) {
        promise.reject("TRIM_BUSY", "A Reel is already being exported")
        return@runOnUiQueueThread
      }
      busy = true
      val output = File(reactApplicationContext.cacheDir, "salemx-trim-${System.currentTimeMillis()}.mp4")
      try {
        val clipping = MediaItem.ClippingConfiguration.Builder()
          .setStartPositionMs(startMs.toLong())
          .setEndPositionMs(endMs.toLong())
          .build()
        val item = MediaItem.Builder().setUri(Uri.parse(uri)).setClippingConfiguration(clipping).build()
        val edited = EditedMediaItem.Builder(item).build()
        val transformer = Transformer.Builder(reactApplicationContext)
          .addListener(object : Transformer.Listener {
            override fun onCompleted(composition: Composition, exportResult: ExportResult) {
              busy = false
              promise.resolve(Uri.fromFile(output).toString())
            }
            override fun onError(composition: Composition, exportResult: ExportResult, exportException: ExportException) {
              busy = false
              output.delete()
              promise.reject("TRIM_FAILED", exportException.message, exportException)
            }
          }).build()
        transformer.start(edited, output.absolutePath)
      } catch (error: Exception) {
        busy = false
        output.delete()
        promise.reject("TRIM_FAILED", error.message, error)
      }
    }
  }

  @ReactMethod
  fun compose(clips: ReadableArray, promise: Promise) {
    if (clips.size() == 0) {
      promise.reject("EMPTY_CLIPS", "At least one video clip is required")
      return
    }
    reactApplicationContext.runOnUiQueueThread {
      if (busy) {
        promise.reject("TRIM_BUSY", "A Reel is already being exported")
        return@runOnUiQueueThread
      }
      busy = true
      val output = File(reactApplicationContext.cacheDir, "salemx-composed-${System.currentTimeMillis()}.mp4")
      try {
        val sequenceItems = mutableListOf<EditedMediaItem>()
        for (i in 0 until clips.size()) {
          val clip = clips.getMap(i) ?: continue
          val uri = clip.getString("uri") ?: continue
          val startMs = if (clip.hasKey("startMs")) clip.getDouble("startMs") else 0.0
          val endMs = if (clip.hasKey("endMs")) clip.getDouble("endMs") else 0.0

          val builder = MediaItem.Builder().setUri(Uri.parse(uri))
          if (endMs > startMs) {
            val clipping = MediaItem.ClippingConfiguration.Builder()
              .setStartPositionMs(startMs.toLong())
              .setEndPositionMs(endMs.toLong())
              .build()
            builder.setClippingConfiguration(clipping)
          }
          val item = builder.build()
          sequenceItems.add(EditedMediaItem.Builder(item).build())
        }

        if (sequenceItems.isEmpty()) {
          busy = false
          promise.reject("INVALID_CLIPS", "No valid video clips to compose")
          return@runOnUiQueueThread
        }

        val sequence = EditedMediaItemSequence.withAudioAndVideoFrom(sequenceItems)
        val composition = Composition.Builder(listOf(sequence)).build()
        val transformer = Transformer.Builder(reactApplicationContext)
          .addListener(object : Transformer.Listener {
            override fun onCompleted(comp: Composition, exportResult: ExportResult) {
              busy = false
              promise.resolve(Uri.fromFile(output).toString())
            }
            override fun onError(comp: Composition, exportResult: ExportResult, exportException: ExportException) {
              busy = false
              output.delete()
              promise.reject("COMPOSE_FAILED", exportException.message, exportException)
            }
          }).build()
        transformer.start(composition, output.absolutePath)
      } catch (error: Exception) {
        busy = false
        output.delete()
        promise.reject("COMPOSE_FAILED", error.message, error)
      }
    }
  }

  @ReactMethod
  fun detectBeats(uri: String, startMs: Double, durationMs: Double, promise: Promise) {
    if (uri.isBlank() || !startMs.isFinite() || !durationMs.isFinite() || durationMs <= 0) {
      val map = com.facebook.react.bridge.Arguments.createMap().apply {
        putDouble("bpm", 0.0)
        putArray("beats", com.facebook.react.bridge.Arguments.createArray())
        putDouble("confidence", 0.0)
        putString("status", "failed")
        putString("errorMessage", "Invalid parameters for beat detection")
      }
      promise.resolve(map)
      return
    }

    Thread {
      val extractor = android.media.MediaExtractor()
      try {
        if (uri.startsWith("content://") || uri.startsWith("file://")) {
          extractor.setDataSource(reactApplicationContext, Uri.parse(uri), null)
        } else {
          extractor.setDataSource(uri)
        }
        var audioTrackIndex = -1
        for (i in 0 until extractor.trackCount) {
          val f = extractor.getTrackFormat(i)
          val mime = f.getString(android.media.MediaFormat.KEY_MIME) ?: ""
          if (mime.startsWith("audio/")) {
            audioTrackIndex = i
            break
          }
        }
        if (audioTrackIndex == -1) {
          extractor.release()
          val map = com.facebook.react.bridge.Arguments.createMap().apply {
            putDouble("bpm", 0.0)
            putArray("beats", com.facebook.react.bridge.Arguments.createArray())
            putDouble("confidence", 0.0)
            putString("status", "failed")
            putString("errorMessage", "No audio track found in media")
          }
          promise.resolve(map)
          return@Thread
        }

        extractor.selectTrack(audioTrackIndex)
        val startUs = (Math.max(0.0, startMs) * 1000).toLong()
        val endUs = ((startMs + durationMs) * 1000).toLong()
        extractor.seekTo(startUs, android.media.MediaExtractor.SEEK_TO_CLOSEST_SYNC)

        val frameMs = 50.0
        val numFrames = Math.max(1, (durationMs / frameMs).toInt())
        val frameEnergies = DoubleArray(numFrames)

        val buffer = java.nio.ByteBuffer.allocate(64 * 1024)
        while (true) {
          val sampleTimeUs = extractor.sampleTime
          if (sampleTimeUs < 0 || sampleTimeUs > endUs) break
          val sampleSize = extractor.readSampleData(buffer, 0)
          if (sampleSize <= 0) break

          val relMs = (sampleTimeUs - startUs) / 1000.0
          if (relMs >= 0 && relMs < durationMs) {
            val frameIdx = (relMs / frameMs).toInt()
            if (frameIdx in 0 until numFrames) {
              frameEnergies[frameIdx] += sampleSize.toDouble()
            }
          }
          extractor.advance()
          buffer.clear()
        }
        extractor.release()

        var maxEnergy = 0.0
        for (e in frameEnergies) {
          if (e > maxEnergy) maxEnergy = e
        }

        if (maxEnergy <= 0.0) {
          val map = com.facebook.react.bridge.Arguments.createMap().apply {
            putDouble("bpm", 0.0)
            putArray("beats", com.facebook.react.bridge.Arguments.createArray())
            putDouble("confidence", 0.0)
            putString("status", "low_energy")
            putString("errorMessage", "Audio has no detected energy")
          }
          promise.resolve(map)
          return@Thread
        }

        val novelty = DoubleArray(numFrames)
        for (i in 1 until numFrames) {
          val diff = frameEnergies[i] - frameEnergies[i - 1]
          novelty[i] = if (diff > 0) diff else 0.0
        }

        var meanNov = 0.0
        for (v in novelty) meanNov += v
        meanNov /= numFrames
        var varNov = 0.0
        for (v in novelty) varNov += (v - meanNov) * (v - meanNov)
        val stdNov = Math.sqrt(varNov / numFrames)
        val threshold = Math.max(meanNov + 0.8 * stdNov, maxEnergy * 0.15)

        val beatTimestamps = mutableListOf<Double>()
        val minIntervalFrames = (300.0 / frameMs).toInt()
        var lastPeakFrame = -minIntervalFrames

        for (i in 1 until numFrames - 1) {
          if (novelty[i] > threshold && novelty[i] >= novelty[i - 1] && novelty[i] >= novelty[i + 1]) {
            if (i - lastPeakFrame >= minIntervalFrames) {
              beatTimestamps.add(i * frameMs)
              lastPeakFrame = i
            }
          }
        }

        var estimatedBpm = 120.0
        var confidence = 0.75
        if (beatTimestamps.size >= 3) {
          val intervals = mutableListOf<Double>()
          for (k in 1 until beatTimestamps.size) {
            intervals.add(beatTimestamps[k] - beatTimestamps[k - 1])
          }
          intervals.sort()
          val medianIntervalMs = intervals[intervals.size / 2]
          if (medianIntervalMs > 0) {
            var rawBpm = 60000.0 / medianIntervalMs
            while (rawBpm < 70.0) rawBpm *= 2.0
            while (rawBpm > 180.0) rawBpm /= 2.0
            estimatedBpm = Math.round(rawBpm * 10.0) / 10.0
            confidence = 0.85
          }
        }

        val beatsArray = com.facebook.react.bridge.Arguments.createArray()
        for (ts in beatTimestamps) {
          beatsArray.pushDouble(ts)
        }

        val map = com.facebook.react.bridge.Arguments.createMap().apply {
          putDouble("bpm", estimatedBpm)
          putArray("beats", beatsArray)
          putDouble("confidence", confidence)
          putString("status", "success")
        }
        promise.resolve(map)
      } catch (e: Exception) {
        try { extractor.release() } catch (_: Exception) {}
        val map = com.facebook.react.bridge.Arguments.createMap().apply {
          putDouble("bpm", 0.0)
          putArray("beats", com.facebook.react.bridge.Arguments.createArray())
          putDouble("confidence", 0.0)
          putString("status", "failed")
          putString("errorMessage", e.message ?: "Failed to analyze audio beats")
        }
        promise.resolve(map)
      }
    }.start()
  }
}

class SalemxReelTrimPackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> = listOf(SalemxReelTrimmer(context))
  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}
