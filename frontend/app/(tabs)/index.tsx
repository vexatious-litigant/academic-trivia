import { Feather } from "@react-native-vector-icons/feather";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api } from "@/src/api";
import { Button, ErrorNote, SectionLabel } from "@/src/components/ui";
import { F, radius, space } from "@/src/fonts";
import { usesNativeTabs } from "@/src/navigation";
import { DEFAULT_SETUP, LEVELS, loadSetup, saveSetup, Setup, setupToParams } from "@/src/session";
import { makeStyles, useTheme } from "@/src/theme";

const HERO =
  "https://images.unsplash.com/photo-1620418730874-c79aea2de776?crop=entropy&cs=srgb&fm=jpg&w=1200&q=80";

export default function SetupScreen() {
  const s = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;
  const [setup, setSetup] = useState<Setup>(DEFAULT_SETUP);
  const cats = useQuery({ queryKey: ["categories"], queryFn: api.categories, staleTime: Infinity });

  useEffect(() => {
    loadSetup().then(setSetup);
  }, []);

  const update = (patch: Partial<Setup>) =>
    setSetup((prev) => {
      const next = { ...prev, ...patch };
      saveSetup(next);
      return next;
    });

  const toggleCat = (key: string) => {
    const set = new Set(setup.categories);
    if (set.has(key)) set.delete(key);
    else set.add(key);
    const all = cats.data?.length ?? 0;
    update({ categories: set.size === all ? [] : Array.from(set) });
  };

  const start = () => router.push({ pathname: "/game", params: setupToParams(setup) });
  const levelInfo = setup.level ? LEVELS[setup.level - 1] : null;

  return (
    <View style={s.screen} testID="setup-screen">
      <ScrollView contentContainerStyle={{ paddingBottom: space.xl }} showsVerticalScrollIndicator={false}>
        <View style={[s.hero, { paddingTop: insets.top + space.xxl }]}>
          <Image source={{ uri: HERO }} style={s.heroImg} contentFit="cover" transition={300} />
          <LinearGradient colors={[colors.scrimClear, colors.scrim]} style={s.heroImg} />
          <Text style={s.kicker}>Est. for the well-read</Text>
          <Text style={s.title} testID="app-title">Scholar Trivia</Text>
          <Text style={s.subtitle}>Free recall first. Choices cost half the credit.</Text>
        </View>

        <Animated.View entering={FadeInDown.duration(400)} style={s.body}>
          <SectionLabel>Format</SectionLabel>
          <View style={s.modeRow}>
            <ModeCard
              testID="mode-finite"
              active={setup.mode === "finite"}
              icon="flag"
              title="Examination"
              text="A fixed set of questions, then your certificate."
              onPress={() => update({ mode: "finite" })}
            />
            <ModeCard
              testID="mode-endless"
              active={setup.mode === "endless"}
              icon="repeat"
              title="Endless practice"
              text="Keep going until you choose to stop."
              onPress={() => update({ mode: "endless" })}
            />
          </View>
          {setup.mode === "finite" ? (
            <View style={s.segment}>
              {[10, 20, 30].map((n) => (
                <Pressable
                  key={n}
                  testID={`length-${n}`}
                  onPress={() => update({ length: n })}
                  style={[s.segItem, setup.length === n && s.segActive]}
                >
                  <Text style={[s.segText, setup.length === n && s.segTextActive]}>{n} questions</Text>
                </Pressable>
              ))}
            </View>
          ) : null}

          <View style={s.gap} />
          <View style={s.labelRow}>
            <SectionLabel>Disciplines</SectionLabel>
            <Text style={s.count} testID="category-count">
              {setup.categories.length === 0 ? "All" : `${setup.categories.length} selected`}
            </Text>
          </View>
          {cats.isLoading ? (
            <ActivityIndicator color={colors.brandPrimary} />
          ) : cats.isError ? (
            <ErrorNote message="Could not load disciplines." onRetry={() => cats.refetch()} testID="categories-error" />
          ) : (
            <View style={s.chips}>
              <Chip testID="category-all" label="All disciplines" active={setup.categories.length === 0} onPress={() => update({ categories: [] })} />
              {cats.data?.map((c) => (
                <Chip
                  key={c.key}
                  testID={`category-${c.key}`}
                  label={c.label}
                  active={setup.categories.includes(c.key)}
                  onPress={() => toggleCat(c.key)}
                />
              ))}
            </View>
          )}

          <View style={s.gap} />
          <SectionLabel>Level</SectionLabel>
          <View style={s.segment}>
            {LEVELS.map((l) => (
              <Pressable
                key={l.value}
                testID={`level-${l.value}`}
                onPress={() => update({ level: l.value })}
                style={[s.segItem, setup.level === l.value && s.segActive]}
              >
                <Text style={[s.segNum, setup.level === l.value && s.segTextActive]}>{l.value}</Text>
              </Pressable>
            ))}
            <Pressable testID="level-random" onPress={() => update({ level: null })} style={[s.segItem, s.segWide, setup.level === null && s.segActive]}>
              <Text style={[s.segText, setup.level === null && s.segTextActive]}>Random</Text>
            </Pressable>
          </View>
          <Text style={s.levelNote} testID="level-description">
            {levelInfo ? `${levelInfo.name} — ${levelInfo.blurb}. Worth ${levelInfo.value} pts.` : "Mixed levels, weighted toward 2–4. Worth 1–5 pts each."}
          </Text>

          <View style={s.rules}>
            <Feather name="feather" size={16} color={colors.brandPrimary} />
            <Text style={s.rulesText}>
              Type your answer for full level points. Revealing four choices halves that question’s credit, and there is no going back.
            </Text>
          </View>
        </Animated.View>
      </ScrollView>
      <View style={[s.cta, { paddingBottom: bottomChrome + space.lg }]}>
        <Button label="Commence" icon="arrow-right" onPress={start} testID="start-game-button" />
      </View>
    </View>
  );
}

function ModeCard(p: { testID: string; active: boolean; icon: "flag" | "repeat"; title: string; text: string; onPress: () => void }) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable testID={p.testID} onPress={p.onPress} style={({ pressed }) => [s.mode, p.active && s.modeActive, pressed && { opacity: 0.9 }]}>
      <Feather name={p.icon} size={18} color={p.active ? colors.brandPrimary : colors.muted} />
      <Text style={s.modeTitle}>{p.title}</Text>
      <Text style={s.modeText}>{p.text}</Text>
    </Pressable>
  );
}

function Chip({ label, active, onPress, testID }: { label: string; active: boolean; onPress: () => void; testID: string }) {
  const s = useStyles();
  return (
    <Pressable testID={testID} onPress={onPress} style={[s.chip, active && s.chipActive]}>
      <Text style={[s.chipText, active && s.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.surface },
  hero: { minHeight: 280, justifyContent: "flex-end", paddingHorizontal: space.xl, paddingBottom: space.xl, overflow: "hidden" },
  heroImg: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  kicker: { fontFamily: F.bold, fontSize: 11, letterSpacing: 2, textTransform: "uppercase", color: c.onSurfaceInverse, opacity: 0.8 },
  title: { fontFamily: F.display, fontSize: 46, lineHeight: 50, color: c.onSurfaceInverse, marginTop: space.xs },
  subtitle: { fontFamily: F.italic, fontSize: 19, color: c.onSurfaceInverse, opacity: 0.9, marginTop: space.xs },
  body: { paddingHorizontal: space.xl, paddingTop: space.xl },
  gap: { height: space.xl },
  modeRow: { flexDirection: "row", gap: space.md },
  mode: { flex: 1, padding: space.lg, borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceSecondary, gap: space.xs },
  modeActive: { borderColor: c.brandPrimary, backgroundColor: c.brandTertiary },
  modeTitle: { fontFamily: F.display, fontSize: 21, color: c.onSurface, marginTop: space.xs },
  modeText: { fontFamily: F.body, fontSize: 13, lineHeight: 18, color: c.muted },
  segment: { flexDirection: "row", borderWidth: 1, borderColor: c.borderStrong, borderRadius: radius.md, overflow: "hidden", marginTop: space.md },
  segItem: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", backgroundColor: c.surfaceSecondary, borderRightWidth: 1, borderRightColor: c.border },
  segWide: { flex: 2, borderRightWidth: 0 },
  segActive: { backgroundColor: c.brandPrimary },
  segText: { fontFamily: F.medium, fontSize: 13, color: c.onSurfaceTertiary },
  segNum: { fontFamily: F.display, fontSize: 20, color: c.onSurfaceTertiary },
  segTextActive: { color: c.onBrandPrimary },
  labelRow: { flexDirection: "row", justifyContent: "space-between" },
  count: { fontFamily: F.medium, fontSize: 12, color: c.brandPrimary },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  chip: { height: 36, flexShrink: 0, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceTertiary, justifyContent: "center" },
  chipActive: { backgroundColor: c.brandPrimary, borderColor: c.brandPrimary },
  chipText: { fontFamily: F.medium, fontSize: 13, color: c.onSurfaceTertiary },
  chipTextActive: { color: c.onBrandPrimary },
  levelNote: { fontFamily: F.italic, fontSize: 17, color: c.onSurfaceTertiary, marginTop: space.md },
  rules: { flexDirection: "row", gap: space.md, marginTop: space.xl, padding: space.lg, borderTopWidth: 1, borderBottomWidth: 1, borderColor: c.divider },
  rulesText: { flex: 1, fontFamily: F.body, fontSize: 13, lineHeight: 19, color: c.onSurfaceTertiary },
  cta: { paddingHorizontal: space.xl, paddingTop: space.md, backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.divider },
}));
