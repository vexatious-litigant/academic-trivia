import { Feather } from "@react-native-vector-icons/feather";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AnswerResult, api, PublicQuestion } from "@/src/api";
import { Button, ErrorNote } from "@/src/components/ui";
import { F, radius, space } from "@/src/fonts";
import { AnswerRecord, fmtPts, getDeviceId, levelName, paramsToSetup, saveSession, tally } from "@/src/session";
import { makeStyles, useTheme } from "@/src/theme";

type Phase = "loading" | "question" | "feedback" | "exhausted" | "error";
const LETTERS = ["A", "B", "C", "D"];
const METHOD_NOTE: Record<string, string> = {
  spelling: "Accepted with spelling tolerance.",
  ai_review: "Reviewed as a close call.",
  lenient: "Accepted as a close call.",
};

export default function GameScreen() {
  const s = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ mode: string; length: string; cats: string; level: string }>();
  const setup = useMemo(() => paramsToSetup(params), [params]);

  const deviceRef = useRef<string>("");
  const [phase, setPhase] = useState<Phase>("loading");
  const [error, setError] = useState("");
  const [q, setQ] = useState<PublicQuestion | null>(null);
  const [input, setInput] = useState("");
  const [assisted, setAssisted] = useState(false);
  const [choices, setChoices] = useState<string[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [result, setResult] = useState<AnswerResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [records, setRecords] = useState<AnswerRecord[]>([]);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [choicesFailed, setChoicesFailed] = useState(false);
  const [recycleNote, setRecycleNote] = useState(false);
  const startedAt = useRef(new Date().toISOString());

  const t = tally(records);
  const isFinite = setup.mode === "finite";
  const lastOfFinite = isFinite && records.length >= setup.length;

  const loadNext = useCallback(async () => {
    setPhase("loading");
    setInput("");
    setAssisted(false);
    setChoices(null);
    setPicked(null);
    setResult(null);
    setError("");
    setChoicesFailed(false);
    try {
      if (!deviceRef.current) deviceRef.current = await getDeviceId();
      const res = await api.next({
        device_id: deviceRef.current,
        categories: setup.categories,
        level: setup.level,
        exclude: records.map((r) => r.qid),
      });
      if (res.exhausted || !res.question) {
        setPhase("exhausted");
        return;
      }
      setQ(res.question);
      setPhase("question");
    } catch (e) {
      setError((e as Error).message);
      setPhase("error");
    }
  }, [setup, records]);

  useEffect(() => {
    loadNext();
    // first question only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async (response: string, withChoices: boolean) => {
    if (!q || busy) return;
    setBusy(true);
    try {
      const res = await api.answer(q.id, { response, assisted: withChoices });
      setResult(res);
      setRecords((prev) => [
        ...prev,
        {
          qid: q.id, question: q.question, category: q.category, level: q.level, response,
          answer: res.answer, correct: res.correct, assisted: withChoices, points: res.points, possible: res.possible,
        },
      ]);
      if (Platform.OS !== "web") {
        Haptics.notificationAsync(res.correct ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error);
      }
      setPhase("feedback");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const loadChoices = async (qid: string) => {
    setChoicesFailed(false);
    try {
      const res = await api.choices(qid);
      setChoices(res.choices);
    } catch {
      setChoicesFailed(true);
    }
  };

  const reveal = async () => {
    if (!q || assisted) return;
    setAssisted(true); // credit is halved permanently for this question
    await loadChoices(q.id);
  };

  const finish = async (all: AnswerRecord[]) => {
    if (all.length === 0) {
      router.back();
      return;
    }
    const id = `ses_${Date.now().toString(36)}`;
    await saveSession({ id, date: startedAt.current, setup, records: all });
    router.replace({ pathname: "/results", params: { id } });
  };

  const recycle = async () => {
    setPhase("loading");
    try {
      await api.reset({ device_id: deviceRef.current, categories: setup.categories, level: setup.level });
      const res = await api.next({
        device_id: deviceRef.current,
        categories: setup.categories,
        level: setup.level,
        exclude: records.map((r) => r.qid),
      });
      if (res.exhausted || !res.question) {
        setRecycleNote(true); // everything left was already asked in this very session
        setPhase("exhausted");
        return;
      }
      setInput("");
      setAssisted(false);
      setChoices(null);
      setPicked(null);
      setResult(null);
      setError("");
      setQ(res.question);
      setPhase("question");
    } catch (e) {
      setError((e as Error).message);
      setPhase("error");
    }
  };

  const credit = q ? (assisted ? q.level / 2 : q.level) : 0;
  const counter = isFinite
    ? `Question ${Math.min(records.length + (phase === "feedback" ? 0 : 1), setup.length)} of ${setup.length}`
    : `Endless practice · ${records.length} answered`;

  return (
    <View style={s.screen} testID="game-screen">
      <View style={[s.header, { paddingTop: insets.top + space.sm }]}>
        <View style={s.headRow}>
          <Pressable testID="game-end-button" onPress={() => (records.length ? setConfirmEnd(true) : router.back())} style={s.iconBtn} hitSlop={8}>
            <Feather name="x" size={22} color={colors.onSurface} />
          </Pressable>
          <Text style={s.counter} testID="game-counter">{counter}</Text>
          <View style={s.iconBtn} />
        </View>
        <View style={s.metrics}>
          <Metric label="Correct" value={`${t.correct}/${t.total}`} testID="metric-correct" />
          <Metric label="Points" value={`${fmtPts(t.earned)}/${fmtPts(t.possible)}`} testID="metric-points" />
          <Metric label="Unassisted" value={String(t.unassisted)} testID="metric-unassisted" />
          <Metric label="Assisted" value={String(t.assisted)} testID="metric-assisted" last />
        </View>
      </View>

      <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={0}>
        <ScrollView style={s.flex} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
          {phase === "loading" ? (
            <View style={s.loading}><ActivityIndicator color={colors.brandPrimary} size="large" testID="question-loading" /></View>
          ) : phase === "error" ? (
            <ErrorNote message={error || "Something went wrong."} onRetry={loadNext} testID="game-error" />
          ) : phase === "exhausted" ? (
            <View style={s.exhausted} testID="exhausted-panel">
              <Feather name="book" size={28} color={colors.brandPrimary} />
              <Text style={s.exTitle}>You have read every page here.</Text>
              <Text style={s.exText}>
                {recycleNote
                  ? "Every question in this selection has already appeared in this session. Finish to record it, or check back once new questions are shelved."
                  : "New questions for this selection are being written and fact-checked now. Check again shortly, widen your disciplines, or revisit questions you have already seen."}
              </Text>
              <Button label="Check again" icon="refresh-cw" onPress={loadNext} testID="exhausted-retry" />
              {!recycleNote ? (
                <Button label="Revisit seen questions" variant="secondary" onPress={recycle} testID="exhausted-recycle" />
              ) : null}
              {records.length ? (
                <Button label="Finish and record" variant="secondary" icon="award" onPress={() => finish(records)} testID="exhausted-finish" />
              ) : null}
            </View>
          ) : q ? (
            <Animated.View key={q.id} entering={FadeInDown.duration(350)}>
              <View style={s.metaRow}>
                <Text style={s.category} testID="question-category">{q.category.replace("_", " ")}</Text>
                <Text style={s.level} testID="question-level">Level {q.level} · {levelName(q.level)}</Text>
              </View>
              <Text style={s.question} testID="question-text">{q.question}</Text>
              <View style={[s.credit, assisted && s.creditHalf]} testID="question-credit">
                <Feather name={assisted ? "help-circle" : "award"} size={14} color={assisted ? colors.warning : colors.brandPrimary} />
                <Text style={[s.creditText, assisted && { color: colors.warning }]}>
                  {assisted ? "Half credit" : "Full credit"} · {fmtPts(credit)} pts
                </Text>
              </View>

              {phase === "question" && !assisted ? (
                <Animated.View entering={FadeIn}>
                  <TextInput
                    testID="answer-input"
                    value={input}
                    onChangeText={setInput}
                    placeholder="Type your answer"
                    placeholderTextColor={colors.muted}
                    style={s.input}
                    autoCorrect={false}
                    autoCapitalize="none"
                    returnKeyType="done"
                    onSubmitEditing={() => input.trim() && submit(input, false)}
                    autoFocus={Platform.OS !== "web"}
                    maxLength={200}
                  />
                  <View style={s.assistRow}>
                    <Pressable testID="reveal-choices-button" onPress={reveal} style={({ pressed }) => [s.assistBtn, pressed && { opacity: 0.8 }]}>
                      <Feather name="list" size={16} color={colors.brandPrimary} />
                      <Text style={s.assistText}>Reveal choices · ½ credit</Text>
                    </Pressable>
                    <Pressable testID="pass-button" onPress={() => submit("", false)} style={s.passBtn} hitSlop={6}>
                      <Text style={s.passText}>Pass</Text>
                    </Pressable>
                  </View>
                </Animated.View>
              ) : null}

              {assisted && phase === "question" ? (
                choices ? (
                  <Animated.View entering={FadeInDown.duration(300)} style={s.choices}>
                    {choices.map((c, i) => (
                      <Pressable
                        key={c}
                        testID={`choice-${i}`}
                        disabled={busy}
                        onPress={() => {
                          setPicked(c);
                          submit(c, true);
                        }}
                        style={({ pressed }) => [s.choice, (pressed || picked === c) && s.choicePressed]}
                      >
                        <Text style={s.choiceLetter}>{LETTERS[i]}</Text>
                        <Text style={s.choiceText}>{c}</Text>
                      </Pressable>
                    ))}
                  </Animated.View>
                ) : choicesFailed ? (
                  <View style={{ marginTop: space.xl }}>
                    <Button label="Load choices again" variant="secondary" icon="refresh-cw" onPress={() => q && loadChoices(q.id)} testID="choices-retry-button" />
                    <Button label="Pass" variant="ghost" onPress={() => submit("", true)} testID="choices-pass-button" />
                  </View>
                ) : (
                  <ActivityIndicator style={{ marginTop: space.xl }} color={colors.brandPrimary} />
                )
              ) : null}

              {phase === "feedback" && result ? (
                <Animated.View entering={FadeInDown.duration(300)} style={[s.feedback, result.correct ? s.fbGood : s.fbBad]} testID="answer-feedback">
                  <View style={s.fbHead}>
                    <Feather name={result.correct ? "check-circle" : "x-circle"} size={22} color={result.correct ? colors.success : colors.error} />
                    <Text style={[s.fbTitle, { color: result.correct ? colors.success : colors.error }]} testID="feedback-verdict">
                      {result.correct ? "Correct" : "Not quite"}
                    </Text>
                    <Text style={s.fbPts} testID="feedback-points">+{fmtPts(result.points)} pts</Text>
                  </View>
                  {records[records.length - 1]?.response ? (
                    <Text style={s.fbLine}>Your answer: {records[records.length - 1].response}</Text>
                  ) : (
                    <Text style={s.fbLine}>Passed</Text>
                  )}
                  <Text style={s.fbAnswer} testID="feedback-answer">{result.answer}</Text>
                  {result.correct && METHOD_NOTE[result.method] ? <Text style={s.fbNote}>{METHOD_NOTE[result.method]}</Text> : null}
                  {result.explanation ? <Text style={s.fbExplain}>{result.explanation}</Text> : null}
                </Animated.View>
              ) : null}
              {error && phase === "question" ? <Text style={s.inlineError}>{error}</Text> : null}
            </Animated.View>
          ) : null}
        </ScrollView>

        {phase === "question" && !assisted ? (
          <View style={[s.bar, { paddingBottom: insets.bottom + space.lg }]}>
            <Button label="Submit answer" onPress={() => submit(input, false)} disabled={!input.trim()} loading={busy} testID="submit-answer-button" />
          </View>
        ) : null}
        {phase === "feedback" ? (
          <View style={[s.bar, { paddingBottom: insets.bottom + space.lg }]}>
            {lastOfFinite ? (
              <Button label="See your certificate" icon="award" onPress={() => finish(records)} testID="see-results-button" />
            ) : (
              <Button label="Next question" icon="arrow-right" onPress={loadNext} testID="next-question-button" />
            )}
          </View>
        ) : null}
      </KeyboardAvoidingView>

      <Modal visible={confirmEnd} transparent animationType="fade" onRequestClose={() => setConfirmEnd(false)}>
        <Pressable style={s.backdrop} onPress={() => setConfirmEnd(false)} testID="end-modal-backdrop">
          <Pressable style={[s.sheet, { paddingBottom: insets.bottom + space.lg }]} onPress={() => undefined}>
            <Text style={s.sheetTitle}>Close the session?</Text>
            <Text style={s.sheetText}>Your {records.length} answered question{records.length === 1 ? "" : "s"} will be recorded in your ledger.</Text>
            <Button label="End and record" onPress={() => { setConfirmEnd(false); finish(records); }} testID="confirm-end-button" />
            <View style={{ height: space.sm }} />
            <Button label="Keep playing" variant="ghost" onPress={() => setConfirmEnd(false)} testID="cancel-end-button" />
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function Metric({ label, value, testID, last }: { label: string; value: string; testID: string; last?: boolean }) {
  const s = useStyles();
  return (
    <View style={[s.metric, last && { borderRightWidth: 0 }]}>
      <Text style={s.metricValue} testID={testID}>{value}</Text>
      <Text style={s.metricLabel}>{label}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.surface },
  flex: { flex: 1 },
  header: { paddingHorizontal: space.lg, borderBottomWidth: 1, borderBottomColor: c.divider, backgroundColor: c.surface },
  headRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  counter: { fontFamily: F.bold, fontSize: 11, letterSpacing: 1.6, textTransform: "uppercase", color: c.muted },
  metrics: { flexDirection: "row", paddingVertical: space.md },
  metric: { flex: 1, alignItems: "center", borderRightWidth: 1, borderRightColor: c.divider },
  metricValue: { fontFamily: F.display, fontSize: 22, color: c.onSurface },
  metricLabel: { fontFamily: F.medium, fontSize: 10, letterSpacing: 0.8, textTransform: "uppercase", color: c.muted, marginTop: 2 },
  content: { padding: space.xl, paddingBottom: space.xxl, flexGrow: 1 },
  loading: { paddingTop: space.xxxl, alignItems: "center" },
  metaRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: space.lg },
  category: { fontFamily: F.bold, fontSize: 11, letterSpacing: 1.6, textTransform: "uppercase", color: c.brandPrimary },
  level: { fontFamily: F.italic, fontSize: 16, color: c.onSurfaceTertiary },
  question: { fontFamily: F.display, fontSize: 29, lineHeight: 36, color: c.onSurface },
  credit: { flexDirection: "row", alignItems: "center", gap: space.xs, alignSelf: "flex-start", marginTop: space.lg, paddingHorizontal: space.md, height: 28, borderRadius: radius.pill, backgroundColor: c.brandTertiary },
  creditHalf: { backgroundColor: c.warningTint },
  creditText: { fontFamily: F.medium, fontSize: 12, color: c.brandPrimary },
  input: { marginTop: space.xl, minHeight: 56, borderWidth: 1, borderColor: c.borderStrong, borderRadius: radius.md, backgroundColor: c.surfaceSecondary, paddingHorizontal: space.lg, fontFamily: F.body, fontSize: 18, color: c.onSurface },
  assistRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: space.lg },
  assistBtn: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 44, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceSecondary },
  assistText: { fontFamily: F.medium, fontSize: 14, color: c.brandPrimary },
  passBtn: { minHeight: 44, justifyContent: "center", paddingHorizontal: space.md },
  passText: { fontFamily: F.medium, fontSize: 14, color: c.muted, textDecorationLine: "underline" },
  choices: { marginTop: space.xl, gap: space.sm },
  choice: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 56, paddingHorizontal: space.lg, paddingVertical: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceSecondary },
  choicePressed: { borderColor: c.brandPrimary, backgroundColor: c.brandTertiary },
  choiceLetter: { fontFamily: F.display, fontSize: 20, color: c.brandPrimary, width: 20 },
  choiceText: { flex: 1, fontFamily: F.body, fontSize: 16, color: c.onSurface },
  feedback: { marginTop: space.xl, padding: space.lg, borderRadius: radius.lg, borderWidth: 1, gap: space.xs },
  fbGood: { backgroundColor: c.successTint, borderColor: c.brandSecondary },
  fbBad: { backgroundColor: c.errorTint, borderColor: c.borderStrong },
  fbHead: { flexDirection: "row", alignItems: "center", gap: space.sm, marginBottom: space.xs },
  fbTitle: { fontFamily: F.display, fontSize: 24, flex: 1 },
  fbPts: { fontFamily: F.bold, fontSize: 14, color: c.onSurface },
  fbLine: { fontFamily: F.body, fontSize: 13, color: c.muted },
  fbAnswer: { fontFamily: F.display, fontSize: 24, color: c.onSurface, marginTop: space.xs },
  fbNote: { fontFamily: F.italic, fontSize: 15, color: c.onSurfaceTertiary },
  fbExplain: { fontFamily: F.body, fontSize: 14, lineHeight: 20, color: c.onSurfaceTertiary, marginTop: space.sm },
  inlineError: { fontFamily: F.body, fontSize: 13, color: c.error, marginTop: space.md },
  exhausted: { alignItems: "stretch", gap: space.md, paddingTop: space.xl },
  exTitle: { fontFamily: F.display, fontSize: 26, color: c.onSurface },
  exText: { fontFamily: F.body, fontSize: 14, lineHeight: 21, color: c.onSurfaceTertiary, marginBottom: space.sm },
  bar: { paddingHorizontal: space.xl, paddingTop: space.md, borderTopWidth: 1, borderTopColor: c.divider, backgroundColor: c.surface },
  backdrop: { flex: 1, backgroundColor: c.scrim, justifyContent: "flex-end" },
  sheet: { backgroundColor: c.surface, padding: space.xl, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  sheetTitle: { fontFamily: F.display, fontSize: 26, color: c.onSurface },
  sheetText: { fontFamily: F.body, fontSize: 14, color: c.onSurfaceTertiary, marginTop: space.xs, marginBottom: space.xl },
}));
