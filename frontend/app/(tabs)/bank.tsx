import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, Switch, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api } from "@/src/api";
import { Button, ErrorNote, SectionLabel } from "@/src/components/ui";
import { F, space } from "@/src/fonts";
import { usesNativeTabs } from "@/src/navigation";
import { getDeviceId, LEVELS } from "@/src/session";
import { makeStyles, useTheme } from "@/src/theme";

export default function BankScreen() {
  const s = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;
  const [deviceId, setDeviceId] = useState("");
  const [commissioning, setCommissioning] = useState(false);
  useEffect(() => {
    getDeviceId().then(setDeviceId);
  }, []);

  const stats = useQuery({
    queryKey: ["bank", deviceId],
    queryFn: () => api.stats(deviceId),
    enabled: !!deviceId,
    refetchInterval: 15000,
  });

  const toggle = async (v: boolean) => {
    await api.autoGrow(v);
    stats.refetch();
  };
  const commission = async () => {
    setCommissioning(true);
    try {
      await api.replenish([], null);
      await stats.refetch();
    } finally {
      setCommissioning(false);
    }
  };

  const d = stats.data;
  const maxLevel = d ? Math.max(1, ...Object.values(d.level_totals)) : 1;

  return (
    <View style={s.screen} testID="bank-screen">
      <View style={[s.header, { paddingTop: insets.top + space.lg }]}>
        <Text style={s.title}>The Bank</Text>
        <Text style={s.sub}>Original questions, fact-checked before shelving.</Text>
      </View>
      {stats.isLoading || !deviceId ? (
        <ActivityIndicator style={{ marginTop: space.xxl }} color={colors.brandPrimary} />
      ) : stats.isError || !d ? (
        <ErrorNote message="Could not reach the archive." onRetry={() => stats.refetch()} testID="bank-error" />
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: space.xl, paddingBottom: bottomChrome + space.xl }}
          refreshControl={<RefreshControl refreshing={stats.isRefetching} onRefresh={() => stats.refetch()} tintColor={colors.brandPrimary} />}
        >
          <Text style={s.total} testID="bank-total">{d.total.toLocaleString()}</Text>
          <Text style={s.totalSub}>of {d.target.toLocaleString()} questions · {d.seen_total} seen by you</Text>
          <View style={s.track}>
            <View style={[s.fill, { width: `${Math.min(100, (d.total / d.target) * 100)}%` }]} />
          </View>

          <View style={s.gap} />
          <SectionLabel>By level</SectionLabel>
          <View style={s.levels}>
            {LEVELS.map((l) => {
              const n = d.level_totals[String(l.value)] ?? 0;
              return (
                <View key={l.value} style={s.levelCol} testID={`bank-level-${l.value}`}>
                  <View style={s.barBox}>
                    <View style={[s.bar, { height: `${(n / maxLevel) * 100}%` }]} />
                  </View>
                  <Text style={s.levelN}>{n}</Text>
                  <Text style={s.levelName}>{l.name}</Text>
                </View>
              );
            })}
          </View>

          <View style={s.gap} />
          <SectionLabel>The writer</SectionLabel>
          <View style={s.writer} testID="bank-writer">
            <View style={s.writerRow}>
              <View style={{ flex: 1 }}>
                <Text style={s.writerTitle}>{d.grower.running ? "At work" : "Resting"}</Text>
                <Text style={s.writerText} testID="bank-writer-status">
                  {d.grower.current ? `Drafting ${d.grower.current}` : d.grower.auto_grow ? "Waiting for the next batch" : "Growth paused"}
                </Text>
              </View>
              <View style={s.switchBox}>
                <Switch
                  testID="auto-grow-switch"
                  value={d.grower.auto_grow}
                  onValueChange={toggle}
                  trackColor={{ true: colors.brandPrimary, false: colors.borderStrong }}
                  thumbColor={colors.surfaceSecondary}
                />
              </View>
            </View>
            <Text style={s.writerMeta}>
              {d.ai_written} written by AI · {d.grower.accepted} shelved, {d.grower.rejected} failed fact-check, {d.grower.duplicates} duplicates this run
            </Text>
            {d.grower.last_error ? <Text style={s.writerError}>Last issue: {d.grower.last_error}</Text> : null}
            <View style={{ height: space.md }} />
            <Button label="Commission a batch now" variant="secondary" icon="edit-3" loading={commissioning} onPress={commission} testID="commission-button" />
          </View>

          <View style={s.gap} />
          <SectionLabel>Disciplines</SectionLabel>
          {d.categories.map((c) => (
            <View key={c.key} style={s.catRow} testID={`bank-category-${c.key}`}>
              <View style={s.catHead}>
                <Text style={s.catName}>{c.label}</Text>
                <Text style={s.catCount}>{c.seen}/{c.total}</Text>
              </View>
              <View style={s.thin}>
                <View style={[s.thinFill, { width: `${c.total ? (c.seen / c.total) * 100 : 0}%` }]} />
              </View>
              <Text style={s.catLevels}>
                {LEVELS.map((l) => `L${l.value} ${c.levels[String(l.value)] ?? 0}`).join("  ·  ")}
              </Text>
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.surface },
  header: { paddingHorizontal: space.xl, paddingBottom: space.md, borderBottomWidth: 1, borderBottomColor: c.divider },
  title: { fontFamily: F.display, fontSize: 36, color: c.onSurface },
  sub: { fontFamily: F.italic, fontSize: 16, color: c.onSurfaceTertiary },
  total: { fontFamily: F.display, fontSize: 56, color: c.onSurface, lineHeight: 60 },
  totalSub: { fontFamily: F.body, fontSize: 13, color: c.muted },
  track: { height: 3, backgroundColor: c.surfaceTertiary, marginTop: space.md, overflow: "hidden" },
  fill: { height: 3, backgroundColor: c.brandPrimary },
  gap: { height: space.xl },
  levels: { flexDirection: "row", gap: space.sm },
  levelCol: { flex: 1, alignItems: "center" },
  barBox: { height: 80, width: "60%", justifyContent: "flex-end", borderBottomWidth: 1, borderBottomColor: c.borderStrong },
  bar: { backgroundColor: c.brandPrimary, width: "100%", minHeight: 2 },
  levelN: { fontFamily: F.display, fontSize: 18, color: c.onSurface, marginTop: space.xs },
  levelName: { fontFamily: F.medium, fontSize: 10, color: c.muted, textTransform: "uppercase" },
  writer: { borderTopWidth: 1, borderBottomWidth: 1, borderColor: c.divider, paddingVertical: space.lg },
  writerRow: { flexDirection: "row", alignItems: "center", gap: space.md },
  switchBox: { minWidth: 52, minHeight: 44, alignItems: "center", justifyContent: "center" },
  writerTitle: { fontFamily: F.display, fontSize: 22, color: c.onSurface },
  writerText: { fontFamily: F.body, fontSize: 13, color: c.onSurfaceTertiary },
  writerMeta: { fontFamily: F.body, fontSize: 12, color: c.muted, marginTop: space.sm },
  writerError: { fontFamily: F.body, fontSize: 12, color: c.warning, marginTop: space.xs },
  catRow: { paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: c.divider },
  catHead: { flexDirection: "row", justifyContent: "space-between" },
  catName: { fontFamily: F.display, fontSize: 19, color: c.onSurface },
  catCount: { fontFamily: F.medium, fontSize: 13, color: c.brandPrimary },
  thin: { height: 2, backgroundColor: c.surfaceTertiary, marginTop: space.sm, overflow: "hidden" },
  thinFill: { height: 2, backgroundColor: c.brandPrimary },
  catLevels: { fontFamily: F.body, fontSize: 11, color: c.muted, marginTop: space.xs },
}));
