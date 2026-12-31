import { Feather } from "@react-native-vector-icons/feather";
import { Tabs } from "expo-router";
import { NativeTabs } from "expo-router/unstable-native-tabs";
import { Platform } from "react-native";

import { F } from "@/src/fonts";
import { usesNativeTabs } from "@/src/navigation";
import { useTheme } from "@/src/theme";

export default function TabsLayout() {
  const { colors } = useTheme();

  if (usesNativeTabs) {
    return (
      <NativeTabs tintColor={colors.brandPrimary}>
        <NativeTabs.Trigger name="index">
          <NativeTabs.Trigger.Icon sf="graduationcap.fill" />
          <NativeTabs.Trigger.Label>Play</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="history">
          <NativeTabs.Trigger.Icon sf="book.closed.fill" />
          <NativeTabs.Trigger.Label>Ledger</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="bank">
          <NativeTabs.Trigger.Icon sf="building.columns.fill" />
          <NativeTabs.Trigger.Label>Bank</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      </NativeTabs>
    );
  }

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.brandPrimary,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          ...(Platform.OS === "web" ? { height: 64 } : {}),
        },
        tabBarItemStyle: { alignSelf: "center" },
        tabBarLabelStyle: { fontFamily: F.medium, fontSize: 11 },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: "Play", tabBarButtonTestID: "tab-play", tabBarIcon: ({ color }) => <Feather name="book-open" size={22} color={color} /> }}
      />
      <Tabs.Screen
        name="history"
        options={{ title: "Ledger", tabBarButtonTestID: "tab-ledger", tabBarIcon: ({ color }) => <Feather name="list" size={22} color={color} /> }}
      />
      <Tabs.Screen
        name="bank"
        options={{ title: "Bank", tabBarButtonTestID: "tab-bank", tabBarIcon: ({ color }) => <Feather name="archive" size={22} color={color} /> }}
      />
    </Tabs>
  );
}
