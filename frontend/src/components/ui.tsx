import { Feather } from "@react-native-vector-icons/feather";
import { ReactNode } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";

import { F, radius, space } from "@/src/fonts";
import { makeStyles, useTheme } from "@/src/theme";

type BtnProps = {
  label: string;
  onPress: () => void;
  testID: string;
  variant?: "primary" | "secondary" | "ghost";
  icon?: React.ComponentProps<typeof Feather>["name"];
  disabled?: boolean;
  loading?: boolean;
};

export function Button({ label, onPress, testID, variant = "primary", icon, disabled, loading }: BtnProps) {
  const s = useStyles();
  const { colors } = useTheme();
  const fg = variant === "primary" ? colors.onBrandPrimary : colors.brandPrimary;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        s.btn,
        variant === "primary" && s.primary,
        variant === "secondary" && s.secondary,
        variant === "ghost" && s.ghost,
        (disabled || loading) && s.disabled,
        pressed && s.pressed,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={s.row}>
          {icon ? <Feather name={icon} size={18} color={fg} /> : null}
          <Text style={[s.label, { color: fg }]}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  const s = useStyles();
  return <Text style={s.section}>{children}</Text>;
}

export function Centered({ children, testID }: { children: ReactNode; testID?: string }) {
  const s = useStyles();
  return (
    <View style={s.centered} testID={testID}>
      {children}
    </View>
  );
}

export function ErrorNote({ message, onRetry, testID }: { message: string; onRetry: () => void; testID: string }) {
  const s = useStyles();
  return (
    <Centered testID={testID}>
      <Text style={s.errorText}>{message}</Text>
      <View style={{ height: space.lg }} />
      <Button label="Retry" onPress={onRetry} testID={`${testID}-retry`} variant="secondary" icon="refresh-cw" />
    </Centered>
  );
}

const useStyles = makeStyles((c) => ({
  btn: {
    minHeight: 52,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space.lg,
  },
  primary: { backgroundColor: c.brandPrimary },
  secondary: { backgroundColor: c.surfaceSecondary, borderWidth: 1, borderColor: c.brandPrimary },
  ghost: { backgroundColor: "transparent", minHeight: 44 },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm },
  label: { fontFamily: F.medium, fontSize: 16, letterSpacing: 0.2 },
  section: {
    fontFamily: F.bold,
    fontSize: 11,
    letterSpacing: 1.6,
    textTransform: "uppercase",
    color: c.muted,
    marginBottom: space.md,
  },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", padding: space.xl },
  errorText: { fontFamily: F.body, fontSize: 15, color: c.error, textAlign: "center" },
}));
