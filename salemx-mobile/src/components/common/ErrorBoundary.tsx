import { Component, type ErrorInfo, type ReactNode } from "react";
import { StyleSheet, Text, View, Pressable, ScrollView } from "react-native";
import { colors, radius, spacing } from "../../theme";

type Props = {
  children: ReactNode;
};

type State = {
  hasError: boolean;
  error: Error | null;
};

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("ErrorBoundary caught an error:", error, errorInfo);
  }

  handleRestart = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      return (
        <View style={styles.container}>
          <Text style={styles.header}>Salem-X</Text>
          <Text style={styles.title}>Something went wrong</Text>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
            <Text style={styles.errorText}>
              {this.state.error?.message || "An unexpected error occurred."}
            </Text>
            {this.state.error?.stack ? (
              <Text style={styles.stackText}>{this.state.error.stack}</Text>
            ) : null}
          </ScrollView>
          <Pressable style={styles.button} onPress={this.handleRestart}>
            <Text style={styles.buttonText}>Try Again</Text>
          </Pressable>
        </View>
      );
    }

    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
  },
  header: {
    color: colors.primaryOrange,
    fontSize: 22,
    fontWeight: "900",
    marginBottom: spacing.md,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: "700",
    marginBottom: spacing.lg,
  },
  scroll: {
    maxHeight: 300,
    width: "100%",
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.xl,
  },
  scrollContent: {
    paddingBottom: spacing.md,
  },
  errorText: {
    color: colors.error,
    fontSize: 12,
    fontWeight: "600",
    marginBottom: spacing.sm,
  },
  stackText: {
    color: colors.textMuted,
    fontSize: 10,
    fontFamily: "monospace",
  },
  button: {
    backgroundColor: colors.primaryOrange,
    paddingHorizontal: spacing.xxl,
    paddingVertical: spacing.md,
    borderRadius: radius.sm,
  },
  buttonText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: "800",
  },
});
