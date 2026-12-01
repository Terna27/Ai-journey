import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

type Props = {
  visible: boolean;
  stage: "validating" | "composing" | "uploading" | "done" | "error";
  progressText: string;
  errorMessage?: string;
  onRetry?: () => void;
  onCancel?: () => void;
};

export function EditorExportModal({
  visible,
  stage,
  progressText,
  errorMessage,
  onRetry,
  onCancel,
}: Props) {
  return (
    <Modal visible={visible} transparent animationType="fade">
      <View style={styles.backdrop}>
        <View style={styles.card}>
          {stage === "error" ? (
            <View style={styles.content}>
              <View style={styles.errorCircle}>
                <Ionicons name="alert-circle" size={40} color="#EF4444" />
              </View>
              <Text style={styles.title}>Export Failed</Text>
              <Text style={styles.message}>{errorMessage || "An unexpected error occurred."}</Text>

              <View style={styles.buttonRow}>
                {onCancel ? (
                  <Pressable onPress={onCancel} style={styles.cancelBtn}>
                    <Text style={styles.cancelText}>Cancel</Text>
                  </Pressable>
                ) : null}
                {onRetry ? (
                  <Pressable onPress={onRetry} style={styles.retryBtn}>
                    <Text style={styles.retryText}>Try Again</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          ) : stage === "done" ? (
            <View style={styles.content}>
              <View style={styles.successCircle}>
                <Ionicons name="checkmark-circle" size={44} color="#10B981" />
              </View>
              <Text style={styles.title}>Export Complete!</Text>
              <Text style={styles.message}>Your Reel has been uploaded and queued for processing.</Text>
            </View>
          ) : (
            <View style={styles.content}>
              <ActivityIndicator size="large" color="#7C3AED" style={{ marginBottom: 16 }} />
              <Text style={styles.title}>Exporting Video</Text>
              <Text style={styles.message}>{progressText}</Text>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.75)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  card: {
    width: "100%",
    maxWidth: 320,
    backgroundColor: "#1D1B28",
    borderRadius: 16,
    padding: 24,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#2F2B42",
  },
  content: {
    alignItems: "center",
    width: "100%",
  },
  title: {
    fontSize: 18,
    fontWeight: "700",
    color: "#FFFFFF",
    marginBottom: 8,
  },
  message: {
    fontSize: 13,
    color: "rgba(255,255,255,0.7)",
    textAlign: "center",
    lineHeight: 18,
    marginBottom: 16,
  },
  errorCircle: {
    marginBottom: 12,
  },
  successCircle: {
    marginBottom: 12,
  },
  buttonRow: {
    flexDirection: "row",
    gap: 12,
    width: "100%",
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: "#2B283D",
    alignItems: "center",
  },
  cancelText: {
    color: "rgba(255,255,255,0.8)",
    fontWeight: "600",
    fontSize: 13,
  },
  retryBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: "#7C3AED",
    alignItems: "center",
  },
  retryText: {
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 13,
  },
});
