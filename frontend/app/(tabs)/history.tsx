import { Image } from "expo-image";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, Modal, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/src/components/ui";
import { F, radius, space } from "@/src/fonts";
import { usesNativeTabs } from "@/src/navigation";
import { clearHistory, fmtPts, loadHistory, Session, tally } from "@/src/session";
import { makeStyles } from "@/src/theme";

const EMPTY_IMG =
  "https://images.unsplash.com/photo-1491841573634-28140fc7ced7?crop=entropy&cs=srgb&fm=jpg&w=800&q=80";

export default function HistoryScreen() {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [confirm, setConfirm] = useState(false);

  useFocusEffect(
    useCallback(() => {
      loadHistory().then(setSessions);
    }, []),
  );

  const all = tally((sessions ?? []).flatMap((x) => x.records));
  const acc = all.total ? Math.round((all.correct / all.total) * 100) : 0;

  return (
    <View style={s.screen} testID="history-screen">
      <View style={[s.header, { paddingTop: insets.top + space.lg }]}>
        <View style={s.titleRow}>
          <Text style={s.title}>The Ledger</Text>
          {sessions?.length ? (
            <Pressable testID="clear-history-button" onPress={() => setConfirm(true)} hitSlop={8} style={s.clear}>
              <Text style={s.clearText}>Clear</Text>
            </Pressable>
          ) : null}
        </View>
        {sessions?.length ? (
          <View style={s.summary} testID="history-summary">
            <Stat value={String(sessions.length)} label="Sessions" />
            <Stat value={`${acc}%`} label="Accuracy" />
            <Stat value={`${fmtPts(all.earned)}/${fmtPts(all.possible)}`} label="Points" />
            <Stat value={`${all.unassisted}·${all.assisted}`} label="Free·Assisted" last />
          </View>
        ) : null}
      </View>
      <FlatList
        data={sessions ?? []}
        keyExtractor={(x) => x.id}
        contentContainerStyle={{ paddingHorizontal: space.xl, paddingBottom: bottomChrome + space.xl, flexGrow: 1 }}
        ListEmptyComponent={
          sessions ? (
            <View style={s.empty} testID="history-empty">
              <Image source={{ uri: EMPTY_IMG }} style={s.emptyImg} contentFit="cover" />
              <Text style={s.emptyTitle}>Your academic ledger is blank.</Text>
              <Text style={s.emptyText}>Every session you finish is recorded here, on this device.</Text>
              <Button label="Begin a session" onPress={() => router.navigate("/")} testID="history-begin-button" />
            </View>
          ) : null
        }
        renderItem={({ item, index }) => {
          const t = tally(item.records);
          const d = new Date(item.date);
          return (
            <Pressable
              testID={`history-item-${index}`}
              onPress={() => router.push({ pathname: "/results", params: { id: item.id } })}
              style={({ pressed }) => [s.row, pressed && { opacity: 0.7 }]}
            >
              <View style={s.dateCol}>
                <Text style={s.day}>{d.getDate()}</Text>
                <Text style={s.month}>{d.toLocaleDateString(undefined, { month: "short" })}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.rowTitle}>{item.setup.mode === "finite" ? "Examination" : "Endless practice"}</Text>
                <Text style={s.rowSub} numberOfLines={1}>
                  {item.setup.categories.length ? item.setup.categories.map((c) => c.replace("_", " ")).join(", ") : "All disciplines"}
                  {" · "}
                  {item.setup.level ? `Level ${item.setup.level}` : "Random"}
                </Text>
              </View>
              <View style={s.scoreCol}>
                <Text style={s.score}>{fmtPts(t.earned)}/{fmtPts(t.possible)}</Text>
                <Text style={s.scoreSub}>{t.correct}/{t.total} correct</Text>
              </View>
            </Pressable>
          );
        }}
      />
      <Modal visible={confirm} transparent animationType="fade" onRequestClose={() => setConfirm(false)}>
        <Pressable style={s.backdrop} onPress={() => setConfirm(false)}>
          <Pressable style={[s.sheet, { paddingBottom: insets.bottom + space.lg }]} onPress={() => undefined}>
            <Text style={s.sheetTitle}>Clear the ledger?</Text>
            <Text style={s.sheetText}>All session records on this device will be erased.</Text>
            <Button
              label="Clear history"
              onPress={async () => {
                await clearHistory();
                setSessions([]);
                setConfirm(false);
              }}
              testID="confirm-clear-button"
            />
            <View style={{ height: space.sm }} />
            <Button label="Keep records" variant="ghost" onPress={() => setConfirm(false)} testID="cancel-clear-button" />
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function Stat({ value, label, last }: { value: string; label: string; last?: boolean }) {
  const s = useStyles();
  return (
    <View style={[s.stat, last && { borderRightWidth: 0 }]}>
      <Text style={s.statValue}>{value}</Text>
      <Text style={s.statLabel}>{label}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.surface },
  header: { paddingHorizontal: space.xl, borderBottomWidth: 1, borderBottomColor: c.divider, paddingBottom: space.md },
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontFamily: F.display, fontSize: 36, color: c.onSurface },
  clear: { minHeight: 44, justifyContent: "center" },
  clearText: { fontFamily: F.medium, fontSize: 14, color: c.error },
  summary: { flexDirection: "row", marginTop: space.sm },
  stat: { flex: 1, borderRightWidth: 1, borderRightColor: c.divider, alignItems: "center" },
  statValue: { fontFamily: F.display, fontSize: 20, color: c.onSurface },
  statLabel: { fontFamily: F.medium, fontSize: 10, letterSpacing: 0.6, textTransform: "uppercase", color: c.muted },
  row: { flexDirection: "row", alignItems: "center", gap: space.lg, paddingVertical: space.lg, borderBottomWidth: 1, borderBottomColor: c.divider },
  dateCol: { width: 40, alignItems: "center" },
  day: { fontFamily: F.display, fontSize: 26, color: c.onSurface, lineHeight: 28 },
  month: { fontFamily: F.medium, fontSize: 11, textTransform: "uppercase", color: c.muted },
  rowTitle: { fontFamily: F.display, fontSize: 19, color: c.onSurface },
  rowSub: { fontFamily: F.body, fontSize: 12, color: c.muted, textTransform: "capitalize" },
  scoreCol: { alignItems: "flex-end" },
  score: { fontFamily: F.display, fontSize: 20, color: c.brandPrimary },
  scoreSub: { fontFamily: F.body, fontSize: 11, color: c.muted },
  empty: { flex: 1, alignItems: "stretch", paddingTop: space.xl, gap: space.md },
  emptyImg: { height: 200, borderRadius: radius.md },
  emptyTitle: { fontFamily: F.display, fontSize: 26, color: c.onSurface, marginTop: space.sm },
  emptyText: { fontFamily: F.body, fontSize: 14, color: c.onSurfaceTertiary, marginBottom: space.sm },
  backdrop: { flex: 1, backgroundColor: c.scrim, justifyContent: "flex-end" },
  sheet: { backgroundColor: c.surface, padding: space.xl, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  sheetTitle: { fontFamily: F.display, fontSize: 26, color: c.onSurface },
  sheetText: { fontFamily: F.body, fontSize: 14, color: c.onSurfaceTertiary, marginTop: space.xs, marginBottom: space.xl },
}));
