import { Feather } from "@react-native-vector-icons/feather";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, Centered } from "@/src/components/ui";
import { F, radius, space } from "@/src/fonts";
import { fmtPts, getSession, levelName, Session, setupToParams, tally } from "@/src/session";
import { makeStyles, useTheme } from "@/src/theme";

export default function ResultsScreen() {
  const s = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    getSession(String(id)).then(setSession);
  }, [id]);

  const goHome = () => (router.canGoBack() ? router.back() : router.replace("/"));

  if (session === undefined) {
    return <Centered><ActivityIndicator color={colors.brandPrimary} /></Centered>;
  }
  if (session === null) {
    return (
      <View style={[s.screen, { paddingTop: insets.top }]}>
        <Centered testID="results-missing">
          <Text style={s.note}>This session is not in your ledger.</Text>
          <View style={{ height: space.lg }} />
          <Button label="Return to setup" onPress={() => router.replace("/")} testID="results-home-button" />
        </Centered>
      </View>
    );
  }

  const t = tally(session.records);
  const pct = t.possible ? Math.round((t.earned / t.possible) * 100) : 0;
  const date = new Date(session.date);
  const cats = session.setup.categories.length ? `${session.setup.categories.length} disciplines` : "All disciplines";
  const lvl = session.setup.level ? `Level ${session.setup.level}` : "Random levels";

  return (
    <View style={s.screen} testID="results-screen">
      <ScrollView contentContainerStyle={[s.content, { paddingTop: insets.top + space.lg }]}>
        <View style={s.topRow}>
          <Button label="Close" variant="ghost" icon="x" onPress={goHome} testID="results-close-button" />
        </View>
        <Animated.View entering={FadeInDown.duration(450)} style={s.cert}>
          <View style={s.certInner}>
            <Text style={s.certKicker}>Certificate of Inquiry</Text>
            <Text style={s.certSub}>
              {session.setup.mode === "finite" ? "Examination" : "Endless practice"} · {cats} · {lvl}
            </Text>
            <Text style={s.big} testID="results-points">
              {fmtPts(t.earned)}
              <Text style={s.bigOf}> / {fmtPts(t.possible)}</Text>
            </Text>
            <Text style={s.bigLabel}>weighted points · {pct}%</Text>
            <View style={s.rule} />
            <Row label="Correct answers" value={`${t.correct} of ${t.total}`} testID="results-correct" />
            <Row label="Unassisted (free recall)" value={`${t.unassistedCorrect} / ${t.unassisted} correct`} testID="results-unassisted" />
            <Row label="Assisted (choices shown)" value={`${t.assistedCorrect} / ${t.assisted} correct`} testID="results-assisted" />
            <Text style={s.date}>{date.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })}</Text>
          </View>
        </Animated.View>

        <Text style={s.reviewTitle}>Review</Text>
        {session.records.map((r, i) => (
          <View key={r.qid} style={s.item} testID={`review-item-${i}`}>
            <Feather name={r.correct ? "check" : "x"} size={18} color={r.correct ? colors.success : colors.error} />
            <View style={{ flex: 1 }}>
              <Text style={s.itemQ}>{r.question}</Text>
              <Text style={s.itemA}>{r.answer}</Text>
              <Text style={s.itemMeta}>
                {r.response ? `You: ${r.response}` : "Passed"} · L{r.level} {levelName(r.level)}
                {r.assisted ? " · choices" : ""}
              </Text>
            </View>
            <Text style={s.itemPts}>{fmtPts(r.points)}/{r.possible}</Text>
          </View>
        ))}
      </ScrollView>
      <View style={[s.bar, { paddingBottom: insets.bottom + space.lg }]}>
        <Button
          label="Play again"
          icon="rotate-cw"
          onPress={() => router.replace({ pathname: "/game", params: setupToParams(session.setup) })}
          testID="results-play-again-button"
        />
        <View style={{ height: space.sm }} />
        <Button label="Return to setup" variant="secondary" onPress={goHome} testID="results-home-button" />
      </View>
    </View>
  );
}

function Row({ label, value, testID }: { label: string; value: string; testID: string }) {
  const s = useStyles();
  return (
    <View style={s.row}>
      <Text style={s.rowLabel}>{label}</Text>
      <Text style={s.rowValue} testID={testID}>{value}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.surface },
  content: { paddingHorizontal: space.xl, paddingBottom: space.xl },
  topRow: { flexDirection: "row", justifyContent: "flex-start", marginLeft: -space.lg },
  note: { fontFamily: F.body, fontSize: 15, color: c.onSurfaceTertiary },
  cert: { borderWidth: 1, borderColor: c.brandPrimary, borderRadius: radius.sm, padding: space.xs, backgroundColor: c.surfaceSecondary },
  certInner: { borderWidth: 1, borderColor: c.borderStrong, borderRadius: radius.sm, padding: space.xl, alignItems: "center" },
  certKicker: { fontFamily: F.bold, fontSize: 11, letterSpacing: 2, textTransform: "uppercase", color: c.brandPrimary },
  certSub: { fontFamily: F.italic, fontSize: 16, color: c.onSurfaceTertiary, marginTop: space.xs, textAlign: "center" },
  big: { fontFamily: F.display, fontSize: 64, color: c.onSurface, marginTop: space.lg },
  bigOf: { fontFamily: F.displayMedium, fontSize: 32, color: c.muted },
  bigLabel: { fontFamily: F.medium, fontSize: 12, letterSpacing: 1, textTransform: "uppercase", color: c.muted },
  rule: { height: 1, alignSelf: "stretch", backgroundColor: c.divider, marginVertical: space.lg },
  row: { flexDirection: "row", justifyContent: "space-between", alignSelf: "stretch", paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: c.divider },
  rowLabel: { fontFamily: F.body, fontSize: 14, color: c.onSurfaceTertiary },
  rowValue: { fontFamily: F.medium, fontSize: 14, color: c.onSurface },
  date: { fontFamily: F.italic, fontSize: 15, color: c.muted, marginTop: space.lg },
  reviewTitle: { fontFamily: F.display, fontSize: 26, color: c.onSurface, marginTop: space.xxl, marginBottom: space.sm },
  item: { flexDirection: "row", gap: space.md, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: c.divider },
  itemQ: { fontFamily: F.body, fontSize: 14, lineHeight: 20, color: c.onSurface },
  itemA: { fontFamily: F.display, fontSize: 18, color: c.brandPrimary, marginTop: 2 },
  itemMeta: { fontFamily: F.body, fontSize: 12, color: c.muted, marginTop: 2 },
  itemPts: { fontFamily: F.medium, fontSize: 13, color: c.onSurface },
  bar: { paddingHorizontal: space.xl, paddingTop: space.md, borderTopWidth: 1, borderTopColor: c.divider, backgroundColor: c.surface },
}));
