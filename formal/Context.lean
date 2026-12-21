/-!
  KamiPrompt の汎用コンテキスト選択に関する小さな形式モデル。

  候補の意味やAIの応答をモデル化せず、ホストが許可した順列から
  件数とUTF-8 JSON配列の予算を守って選ぶ部分だけを扱う。
-/
namespace KamiPromptContext

structure Candidate where
  id : Nat
  jsonElement : String
  deriving DecidableEq, Repr

namespace Candidate

def bytes (c : Candidate) : Nat := c.jsonElement.utf8ByteSize

end Candidate

structure Context where
  required : List String
  candidates : List Candidate
  deriving Repr

def tailBytes : Bool → List Candidate → Nat
  | _, [] => 0
  | first, c :: cs => (if first then 0 else 1) + Candidate.bytes c + tailBytes false cs

def jsonArrayBytes : List Candidate → Nat
  | [] => 0
  | xs => 2 + tailBytes true xs

def pickAux (limit count : Nat) : List Candidate → List Candidate → List Candidate
  | acc, [] => acc
  | acc, c :: cs =>
      match count with
      | 0 => acc
      | n + 1 =>
          if jsonArrayBytes (acc ++ [c]) ≤ limit then
            pickAux limit n (acc ++ [c]) cs
          else
            pickAux limit (n + 1) acc cs

def pickBudget (maxCount maxBytes : Nat) (xs : List Candidate) : List Candidate :=
  if 2 ≤ maxBytes then pickAux maxBytes maxCount [] xs else []

def Allowed (host permutation : List Candidate) : Prop := permutation.Perm host

def selectedContext (ctx : Context) (permutation : List Candidate)
    (maxCount maxBytes : Nat) : Context :=
  { required := ctx.required, candidates := pickBudget maxCount maxBytes permutation }

def goodDecision (xs : List α) (yes failed : α → Bool) : Bool :=
  (List.filter failed xs).isEmpty && (List.filter yes xs).length == 1

def chooseOne (xs : List α) (yes failed : α → Bool) : List α :=
  if goodDecision xs yes failed then List.filter yes xs else []

theorem pickAux_budget (limit count : Nat) (acc xs : List Candidate)
    (h : jsonArrayBytes acc ≤ limit) :
    jsonArrayBytes (pickAux limit count acc xs) ≤ limit := by
  induction xs generalizing acc count with
  | nil => simpa [pickAux] using h
  | cons c cs ih =>
    cases count with
    | zero => simpa [pickAux] using h
    | succ n =>
      simp only [pickAux]
      split
      · exact ih n (acc ++ [c]) (by assumption)
      · exact ih (n + 1) acc h

theorem pickBudget_budget (maxCount maxBytes : Nat) (xs : List Candidate) :
    jsonArrayBytes (pickBudget maxCount maxBytes xs) ≤ maxBytes := by
  by_cases h : 2 ≤ maxBytes
  · simp [pickBudget, h]
    apply pickAux_budget
    simp [jsonArrayBytes]
  · simp [pickBudget, h]
    exact Nat.zero_le _

theorem pickAux_count (limit count : Nat) (acc xs : List Candidate) :
    (pickAux limit count acc xs).length ≤ acc.length + count := by
  induction xs generalizing acc count with
  | nil => simp [pickAux]
  | cons c cs ih =>
    cases count with
    | zero => simp [pickAux]
    | succ n =>
      simp only [pickAux]
      split
      · have h := ih n (acc ++ [c])
        simp at h ⊢
        omega
      · exact ih (n + 1) acc

theorem pick_count (maxCount maxBytes : Nat) (xs : List Candidate) :
    (pickBudget maxCount maxBytes xs).length ≤ maxCount := by
  by_cases h : 2 ≤ maxBytes
  · simp [pickBudget, h]
    simpa using (pickAux_count maxBytes maxCount [] xs)
  · simp [pickBudget, h]

theorem pickAux_sublist (limit count : Nat) (acc xs : List Candidate) :
    (pickAux limit count acc xs).Sublist (acc ++ xs) := by
  induction xs generalizing acc count with
  | nil => simp [pickAux]
  | cons c cs ih =>
    cases count with
    | zero => simp [pickAux]
    | succ n =>
      simp only [pickAux]
      split
      · simpa [List.append_assoc] using ih n (acc ++ [c])
      · have htail : (acc ++ cs).Sublist (acc ++ c :: cs) := by
          apply List.Sublist.append_left
          exact List.Sublist.cons c (List.Sublist.refl cs)
        exact (ih (n + 1) acc).trans htail

theorem pickBudget_sublist (maxCount maxBytes : Nat) (xs : List Candidate) :
    (pickBudget maxCount maxBytes xs).Sublist xs := by
  by_cases h : 2 ≤ maxBytes
  · simp [pickBudget, h]
    simpa using pickAux_sublist maxBytes maxCount [] xs
  · simp [pickBudget, h]

theorem pick_mem_allowed (host permutation : List Candidate)
    (hallowed : Allowed host permutation) (maxCount maxBytes : Nat) (c : Candidate)
    (hc : c ∈ pickBudget maxCount maxBytes permutation) : c ∈ host := by
  have hp : pickBudget maxCount maxBytes permutation ⊆ permutation :=
    (pickBudget_sublist maxCount maxBytes permutation).subset
  exact hallowed.mem_iff.mp (hp hc)

theorem selected_required (ctx : Context) (permutation : List Candidate)
    (maxCount maxBytes : Nat) :
    (selectedContext ctx permutation maxCount maxBytes).required = ctx.required := by
  rfl

theorem selected_budget (ctx : Context) (permutation : List Candidate)
    (maxCount maxBytes : Nat) :
    jsonArrayBytes (selectedContext ctx permutation maxCount maxBytes).candidates ≤ maxBytes := by
  exact pickBudget_budget maxCount maxBytes permutation

theorem selected_allowed (ctx : Context) (host permutation : List Candidate)
    (hallowed : Allowed host permutation) (maxCount maxBytes : Nat) (c : Candidate)
    (hc : c ∈ (selectedContext ctx permutation maxCount maxBytes).candidates) :
    c ∈ host := by
  exact pick_mem_allowed host permutation hallowed maxCount maxBytes c hc

theorem chooseOne_good (xs : List α) (yes failed : α → Bool)
    (h : goodDecision xs yes failed = true) :
    chooseOne xs yes failed = List.filter yes xs := by
  simp [chooseOne, h]

theorem chooseOne_good_length (xs : List α) (yes failed : α → Bool)
    (h : goodDecision xs yes failed = true) :
    (chooseOne xs yes failed).length = 1 := by
  rw [chooseOne_good xs yes failed h]
  have hh := congrArg id h
  simp [goodDecision] at hh
  exact hh.2

theorem chooseOne_good_only (xs : List α) (yes failed : α → Bool)
    (h : goodDecision xs yes failed = true) {x : α}
    (hx : x ∈ chooseOne xs yes failed) :
    x ∈ xs ∧ yes x = true ∧ failed x = false := by
  rw [chooseOne_good xs yes failed h] at hx
  have hm : x ∈ xs ∧ yes x = true := List.mem_filter.mp hx
  refine ⟨hm.1, hm.2, ?_⟩
  have hh := congrArg id h
  simp [goodDecision] at hh
  exact hh.1 x hm.1

theorem chooseOne_bad (xs : List α) (yes failed : α → Bool)
    (h : goodDecision xs yes failed = false) :
    chooseOne xs yes failed = [] := by
  simp [chooseOne, h]

/-- Multi-reference mode still fails closed if even one vote failed. -/
def chooseMany (xs : List α) (yes failed : α → Bool) : List α :=
  if (xs.filter failed).isEmpty then xs.filter yes else []

theorem chooseMany_failed (xs : List α) (yes failed : α → Bool) {x : α}
    (h : x ∈ xs) (bad : failed x = true) : chooseMany xs yes failed = [] := by
  have mem : x ∈ xs.filter failed := List.mem_filter.mpr ⟨h,bad⟩
  unfold chooseMany
  split
  · rename_i e
    simp at e
    exact False.elim (by have nh := e x h; simp [bad] at nh)
  · rfl

theorem chooseMany_sublist (xs : List α) (yes failed : α → Bool) :
    (chooseMany xs yes failed).Sublist xs := by
  unfold chooseMany
  split
  · exact List.filter_sublist
  · exact List.nil_sublist _

theorem many_budget_origin (xs : List Candidate) (yes failed : Candidate → Bool)
    (cnt limit : Nat) (x : Candidate)
    (mem : x ∈ pickBudget cnt limit (chooseMany xs yes failed)) :
    x ∈ xs ∧ yes x = true ∧ failed x = false := by
  have h := (pickBudget_sublist cnt limit (chooseMany xs yes failed)).subset mem
  unfold chooseMany at h
  split at h
  · rename_i good
    simp at good
    obtain ⟨hx, hy⟩ := List.mem_filter.mp h
    exact ⟨hx,hy,good x hx⟩
  · simp at h

end KamiPromptContext

namespace KamiPromptContext

/-! A 1.0 planning abstraction. The caller supplies the deterministic cost
function, so this models bytes and tokens without assuming additivity. -/
structure PlanResult where
  ok : Bool
  required : List Candidate
  selected : List Candidate
  usage : Nat
  reason : Option String

def planUsage (required selected : List Candidate) (reserve : Nat)
    (cost : List Candidate → Nat) : Nat :=
  cost (required ++ selected) + reserve

def planAux (limit reserve maxItems : Nat) (required : List Candidate)
    (cost : List Candidate → Nat) : List Candidate → List Candidate → List Candidate
  | acc, [] => acc
  | acc, c :: cs =>
      if acc.length < maxItems ∧
          planUsage required (acc ++ [c]) reserve cost ≤ limit then
        planAux limit reserve maxItems required cost (acc ++ [c]) cs
      else
        planAux limit reserve maxItems required cost acc cs

def planContext (limit reserve maxItems : Nat) (required candidates : List Candidate)
    (cost : List Candidate → Nat) : PlanResult :=
  if planUsage required [] reserve cost ≤ limit then
    let selected := planAux limit reserve maxItems required cost [] candidates
    {ok := true, required := required, selected := selected,
      usage := planUsage required selected reserve cost, reason := none}
  else
    {ok := false, required := required, selected := [],
      usage := planUsage required [] reserve cost, reason := some "requiredTooLarge"}

theorem planAux_sublist (limit reserve maxItems : Nat) (required : List Candidate)
    (cost : List Candidate → Nat) (acc xs : List Candidate) :
    (planAux limit reserve maxItems required cost acc xs).Sublist (acc ++ xs) := by
  induction xs generalizing acc with
  | nil => simp [planAux]
  | cons c cs ih =>
    simp only [planAux]
    split
    · exact (ih (acc ++ [c])).trans (by
        simp [List.append_assoc])
    · exact (ih acc).trans (by
        apply List.Sublist.append_left
        exact List.Sublist.cons c (List.Sublist.refl cs))

theorem planAux_count (limit reserve maxItems : Nat) (required : List Candidate)
    (cost : List Candidate → Nat) (acc xs : List Candidate) :
    (planAux limit reserve maxItems required cost acc xs).length ≤
      acc.length + xs.length := by
  simpa [List.length_append] using
    (planAux_sublist limit reserve maxItems required cost acc xs).length_le

theorem planAux_usage (limit reserve maxItems : Nat) (required : List Candidate)
    (cost : List Candidate → Nat) (acc xs : List Candidate)
    (h : planUsage required acc reserve cost ≤ limit) :
    planUsage required (planAux limit reserve maxItems required cost acc xs)
      reserve cost ≤ limit := by
  induction xs generalizing acc with
  | nil => simpa [planAux] using h
  | cons c cs ih =>
    simp only [planAux]
    split
    · next hcond => exact ih (acc ++ [c]) hcond.2
    · exact ih acc h

theorem planContext_required (limit reserve maxItems : Nat)
    (required candidates : List Candidate) (cost : List Candidate → Nat) :
    (planContext limit reserve maxItems required candidates cost).required = required := by
  by_cases h : planUsage required [] reserve cost ≤ limit <;> simp [planContext, h]

theorem planContext_selected_sublist (limit reserve maxItems : Nat)
    (required candidates : List Candidate) (cost : List Candidate → Nat)
    (h : planUsage required [] reserve cost ≤ limit) :
    (planContext limit reserve maxItems required candidates cost).selected.Sublist candidates := by
  simp [planContext, h]
  exact (planAux_sublist limit reserve maxItems required cost [] candidates).trans
    (by simp)

theorem planContext_success_usage (limit reserve maxItems : Nat)
    (required candidates : List Candidate) (cost : List Candidate → Nat)
    (h : planUsage required [] reserve cost ≤ limit) :
    (planContext limit reserve maxItems required candidates cost).usage ≤ limit := by
  simp [planContext, h]
  exact planAux_usage limit reserve maxItems required cost [] candidates h

theorem planContext_required_too_large (limit reserve maxItems : Nat)
    (required candidates : List Candidate) (cost : List Candidate → Nat)
    (h : ¬ planUsage required [] reserve cost ≤ limit) :
    (planContext limit reserve maxItems required candidates cost).ok = false ∧
      (planContext limit reserve maxItems required candidates cost).selected = [] ∧
      (planContext limit reserve maxItems required candidates cost).reason =
        some "requiredTooLarge" := by
  simp [planContext, h]

theorem planAux_maxItems (limit reserve maxItems : Nat) (required : List Candidate)
    (cost : List Candidate → Nat) (acc xs : List Candidate)
    (h : acc.length ≤ maxItems) :
    (planAux limit reserve maxItems required cost acc xs).length ≤ maxItems := by
  induction xs generalizing acc with
  | nil => simpa [planAux] using h
  | cons c cs ih =>
    simp only [planAux]
    split
    · next fit => exact ih (acc ++ [c]) (by simp; omega)
    · exact ih acc h

theorem planContext_maxItems (limit reserve maxItems : Nat)
    (required candidates : List Candidate) (cost : List Candidate → Nat) :
    (planContext limit reserve maxItems required candidates cost).selected.length ≤ maxItems := by
  unfold planContext
  split
  · exact planAux_maxItems limit reserve maxItems required cost [] candidates (by simp)
  · simp

-- Replay only the elements appended during this run. The meter always sees
-- the exact same accepted prefix, even if appending can reduce the total.
theorem planAux_replay (limit reserve maxItems : Nat) (required : List Candidate)
    (cost : List Candidate → Nat) (acc xs : List Candidate) :
    ∃ kept, planAux limit reserve maxItems required cost acc xs = acc ++ kept ∧
      planAux limit reserve maxItems required cost acc kept = acc ++ kept := by
  induction xs generalizing acc with
  | nil => exact ⟨[], by simp [planAux]⟩
  | cons c cs ih =>
    by_cases fits : acc.length < maxItems ∧
        planUsage required (acc ++ [c]) reserve cost ≤ limit
    · obtain ⟨kept,h₁,h₂⟩ := ih (acc ++ [c])
      exact ⟨c :: kept, by simp only [planAux, ite_eq_left fits, h₁, h₂, List.append_assoc,
        List.cons_append, List.nil_append, and_self]⟩
    · simpa only [planAux, ite_eq_right fits] using ih acc

theorem planContext_replay (limit reserve maxItems : Nat)
    (required xs : List Candidate) (cost : List Candidate → Nat) :
    let first := planContext limit reserve maxItems required xs cost
    planContext limit reserve maxItems required first.selected cost = first := by
  by_cases h : planUsage required [] reserve cost ≤ limit
  · obtain ⟨kept,h₁,h₂⟩ := planAux_replay limit reserve maxItems required cost [] xs
    simp only [List.nil_append] at h₁ h₂
    simp [planContext, h, h₁, h₂]
  · simp [planContext, h]

-- Among lists giving exactly this ordered output, the retained list is a
-- shortest input. This says nothing about alternative texts with equal meaning.
theorem planContext_minimum (limit reserve maxItems : Nat)
    (required xs ys : List Candidate) (cost : List Candidate → Nat)
    (same : (planContext limit reserve maxItems required ys cost).selected =
      (planContext limit reserve maxItems required xs cost).selected) :
    (planContext limit reserve maxItems required xs cost).selected.length ≤ ys.length := by
  rw [← same]
  by_cases h : planUsage required [] reserve cost ≤ limit
  · exact (planContext_selected_sublist limit reserve maxItems required ys cost h).length_le
  · simp [planContext, h]

theorem planAux_append (limit reserve maxItems : Nat) (required : List Candidate)
    (cost : List Candidate → Nat) (acc xs ys : List Candidate) :
    planAux limit reserve maxItems required cost acc (xs ++ ys) =
      planAux limit reserve maxItems required cost
        (planAux limit reserve maxItems required cost acc xs) ys := by
  induction xs generalizing acc with
  | nil => simp [planAux]
  | cons c cs ih =>
    simp only [List.cons_append, planAux]
    split <;> apply ih

theorem planContext_prefix_append (limit reserve maxItems : Nat)
    (required xs ys : List Candidate) (cost : List Candidate → Nat) :
    let front := planContext limit reserve maxItems required xs cost
    planContext limit reserve maxItems required (front.selected ++ ys) cost =
      planContext limit reserve maxItems required (xs ++ ys) cost := by
  by_cases h : planUsage required [] reserve cost ≤ limit
  · obtain ⟨kept,h₁,h₂⟩ := planAux_replay limit reserve maxItems required cost [] xs
    simp only [List.nil_append] at h₁ h₂
    simp [planContext, h, planAux_append, h₁, h₂]
  · simp [planContext, h]

-- With a fixed stream and meter the item cap is special: a smaller
-- cap takes a prefix. This is false for a smaller byte or token budget.
theorem planAux_at_capacity (limit reserve maxItems : Nat)
    (required : List Candidate) (cost : List Candidate → Nat)
    (acc xs : List Candidate) (h : acc.length = maxItems) :
    planAux limit reserve maxItems required cost acc xs = acc := by
  induction xs with
  | nil => simp [planAux]
  | cons c cs ih => simp [planAux, h, ih]

theorem planAux_maxItems_take (limit reserve small large : Nat)
    (required : List Candidate) (cost : List Candidate → Nat) (acc xs : List Candidate)
    (hacc : acc.length ≤ small) (hle : small ≤ large) :
    planAux limit reserve small required cost acc xs =
      (planAux limit reserve large required cost acc xs).take small := by
  induction xs generalizing acc with
  | nil => exact (List.take_of_length_le hacc).symm
  | cons c cs ih =>
    by_cases full : acc.length = small
    · obtain ⟨kept,h₁,_⟩ := planAux_replay limit reserve large required cost acc (c :: cs)
      rw [planAux_at_capacity limit reserve small required cost acc (c :: cs) full,
        h₁, ← full, List.take_left]
    · have hs : acc.length < small := by omega
      have hl : acc.length < large := by omega
      by_cases fits : planUsage required (acc ++ [c]) reserve cost ≤ limit
      · simpa [planAux, hs, hl, fits] using ih (acc ++ [c]) (by simp; omega)
      · simpa [planAux, fits] using ih acc hacc

theorem planContext_maxItems_take (limit reserve small large : Nat)
    (required candidates : List Candidate) (cost : List Candidate → Nat) (hle : small ≤ large) :
    (planContext limit reserve small required candidates cost).selected =
      (planContext limit reserve large required candidates cost).selected.take small := by
  by_cases h : planUsage required [] reserve cost ≤ limit
  · simp [planContext, h]
    exact planAux_maxItems_take limit reserve small large required cost [] candidates (by simp) hle
  · simp [planContext, h]

theorem planContext_maxItems_prefix_stable (limit reserve maxItems : Nat)
    (required xs ys : List Candidate) (cost : List Candidate → Nat)
    (full : (planContext limit reserve maxItems required xs cost).selected.length = maxItems) :
    planContext limit reserve maxItems required (xs ++ ys) cost =
      planContext limit reserve maxItems required xs cost := by
  by_cases h : planUsage required [] reserve cost ≤ limit
  · have hfull : (planAux limit reserve maxItems required cost [] xs).length = maxItems := by
      simpa [planContext, h] using full
    have stop := planAux_at_capacity limit reserve maxItems required cost _ ys hfull
    simp [planContext, h, planAux_append, stop]
  · simp [planContext, h]

theorem planContext_relaxed_limit_counterexample :
    let a : Candidate := ⟨1, "a"⟩
    let b : Candidate := ⟨2, "b"⟩
    let cost : List Candidate → Nat := fun xs =>
      if xs = [a] then 10 else if xs = [b] then 5 else 0
    (planContext 5 0 1 [] [a, b] cost).selected = [b] ∧
    (planContext 10 0 1 [] [a, b] cost).selected = [a] ∧
    ¬([b].Sublist [a]) := by
  decide

theorem planContext_relaxed_limit_can_shrink :
    let a : Candidate := ⟨1, "a"⟩
    let b : Candidate := ⟨2, "b"⟩
    let c : Candidate := ⟨3, "c"⟩
    let cost : List Candidate → Nat := fun xs =>
      if xs = [a] then 10 else if xs = [b] then 5 else
      if xs = [b, c] then 5 else if xs = [a, b] then 20 else
      if xs = [a, c] then 20 else 0
    (planContext 5 0 2 [] [a, b, c] cost).selected = [b, c] ∧
    (planContext 10 0 2 [] [a, b, c] cost).selected = [a] := by
  decide

end KamiPromptContext

namespace KamiPromptContext

theorem tailBytes_append_mono (first : Bool) (xs ys : List Candidate) :
    tailBytes first xs ≤ tailBytes first (xs ++ ys) := by
  induction xs generalizing first with
  | nil => simp [tailBytes]
  | cons c cs ih =>
    cases first <;> simp [tailBytes] at * <;> omega

theorem jsonArrayBytes_append_mono (xs ys : List Candidate) :
    jsonArrayBytes xs ≤ jsonArrayBytes (xs ++ ys) := by
  cases xs with
  | nil => simp [jsonArrayBytes]
  | cons c cs =>
    simp only [jsonArrayBytes, tailBytes]
    exact Nat.add_le_add_left (tailBytes_append_mono true (c :: cs) ys) 2

theorem jsonArrayBytes_prefix_single (acc : List Candidate) (c : Candidate)
    (cs : List Candidate) :
    jsonArrayBytes (acc ++ [c]) ≤ jsonArrayBytes (acc ++ c :: cs) := by
  simpa [List.append_assoc] using jsonArrayBytes_append_mono (acc ++ [c]) cs

theorem pickAux_identity (limit count : Nat) (acc xs : List Candidate)
    (hbytes : jsonArrayBytes (acc ++ xs) ≤ limit)
    (hcount : xs.length ≤ count) :
    pickAux limit count acc xs = acc ++ xs := by
  induction xs generalizing acc count with
  | nil => simp [pickAux]
  | cons c cs ih =>
    cases count with
    | zero => simp at hcount
    | succ n =>
      have hprefix : jsonArrayBytes (acc ++ [c]) ≤ limit :=
        Nat.le_trans (jsonArrayBytes_prefix_single acc c cs) hbytes
      have htail : jsonArrayBytes ((acc ++ [c]) ++ cs) ≤ limit := by
        simpa [List.append_assoc] using hbytes
      have hcount' : cs.length ≤ n := by simp at hcount ⊢; omega
      simp only [pickAux]
      split
      · next _ =>
        simpa [List.append_assoc] using ih n (acc ++ [c]) htail hcount'
      · next hn => exact False.elim (hn hprefix)

theorem pickBudget_idempotent (maxCount maxBytes : Nat) (xs : List Candidate) :
    pickBudget maxCount maxBytes (pickBudget maxCount maxBytes xs) =
      pickBudget maxCount maxBytes xs := by
  have hbytes := pickBudget_budget maxCount maxBytes xs
  have hcount := pick_count maxCount maxBytes xs
  by_cases h : 2 ≤ maxBytes
  · have hb : jsonArrayBytes (pickAux maxBytes maxCount [] xs) ≤ maxBytes := by
      simpa [pickBudget, h] using hbytes
    have hc : (pickAux maxBytes maxCount [] xs).length ≤ maxCount := by
      simpa [pickBudget, h] using hcount
    simpa [pickBudget, h] using
      pickAux_identity maxBytes maxCount [] (pickAux maxBytes maxCount [] xs) hb hc
  · simp [pickBudget, h]

theorem pick_output_min_length (maxCount maxBytes : Nat) (xs ys : List Candidate)
    (hys : pickBudget maxCount maxBytes ys = pickBudget maxCount maxBytes xs) :
    (pickBudget maxCount maxBytes xs).length ≤ ys.length := by
  have hs : (pickBudget maxCount maxBytes ys).Sublist ys :=
    pickBudget_sublist maxCount maxBytes ys
  rw [hys] at hs
  exact hs.length_le

theorem pick_output_is_minimal (maxCount maxBytes : Nat) (xs : List Candidate) :
    (pickBudget maxCount maxBytes xs).Sublist xs ∧
      pickBudget maxCount maxBytes (pickBudget maxCount maxBytes xs) =
        pickBudget maxCount maxBytes xs ∧
      ∀ ys, pickBudget maxCount maxBytes ys = pickBudget maxCount maxBytes xs →
        (pickBudget maxCount maxBytes xs).length ≤ ys.length := by
  refine ⟨pickBudget_sublist maxCount maxBytes xs,
    pickBudget_idempotent maxCount maxBytes xs, ?_⟩
  intro ys hys
  exact pick_output_min_length maxCount maxBytes xs ys hys

-- Keep the accepted prefix and its residual capacity. No assumption that the
-- first block fits is needed, and the next comma is charged just once.
theorem pickAux_append (limit count : Nat) (acc xs ys : List Candidate) :
    pickAux limit count acc (xs ++ ys) =
      let front := pickAux limit count acc xs
      pickAux limit (count + acc.length - front.length) front ys := by
  induction xs generalizing acc count with
  | nil => simp [pickAux]
  | cons c cs ih =>
    cases count with
    | zero => cases ys <;> simp [pickAux]
    | succ n =>
      by_cases fits : jsonArrayBytes (acc ++ [c]) ≤ limit
      · simp only [List.cons_append, pickAux, ite_eq_left fits]
        simpa [Nat.add_assoc, Nat.add_comm, Nat.add_left_comm] using ih n (acc ++ [c])
      · simp only [List.cons_append, pickAux, ite_eq_right fits]
        exact ih (n + 1) acc

theorem pickBudget_append (maxCount maxBytes : Nat) (xs ys : List Candidate) :
    pickBudget maxCount maxBytes (xs ++ ys) =
      let front := pickBudget maxCount maxBytes xs
      if 2 ≤ maxBytes then pickAux maxBytes (maxCount - front.length) front ys else [] := by
  by_cases h : 2 ≤ maxBytes
  · simpa [pickBudget,h] using pickAux_append maxBytes maxCount [] xs ys
  · simp [pickBudget,h]

theorem pickBudget_prefix_append (maxCount maxBytes : Nat) (xs ys : List Candidate) :
    pickBudget maxCount maxBytes (pickBudget maxCount maxBytes xs ++ ys) =
      pickBudget maxCount maxBytes (xs ++ ys) := by
  rw [pickBudget_append, pickBudget_append]
  simp [pickBudget_idempotent]

-- Independent truncation before concatenation can lose a short later item.
theorem separate_packing_counterexample :
    let a : Candidate := ⟨1,"1"⟩
    let b : Candidate := ⟨2,"22"⟩
    let c : Candidate := ⟨3,"3"⟩
    pickBudget 2 5 [a,b,c] = [a,c] ∧
      pickBudget 2 5 (pickBudget 2 5 [a] ++ pickBudget 2 5 [b,c]) = [a] := by
  decide

theorem tailBytes_last (first : Bool) (xs : List Candidate) (c : Candidate) :
    c.bytes ≤ tailBytes first (xs ++ [c]) := by
  induction xs generalizing first with
  | nil => simp [tailBytes]
  | cons x xs ih =>
    have := ih false
    simp only [List.cons_append, tailBytes]
    omega

theorem single_fits_if_append_fits (limit : Nat) (acc : List Candidate) (c : Candidate)
    (fits : jsonArrayBytes (acc ++ [c]) ≤ limit) :
    jsonArrayBytes [c] ≤ limit := by
  have last := tailBytes_last true acc c
  have nonempty : acc ++ [c] ≠ [] := by simp
  unfold jsonArrayBytes at fits
  split at fits
  · contradiction
  · simp [jsonArrayBytes,tailBytes]
    omega

theorem pickAux_without_oversize (limit count : Nat) (acc xs : List Candidate) :
    pickAux limit count acc (xs.filter (fun c => decide (jsonArrayBytes [c] ≤ limit))) =
      pickAux limit count acc xs := by
  induction xs generalizing acc count with
  | nil => simp
  | cons c cs ih =>
    by_cases h : jsonArrayBytes [c] ≤ limit
    · cases count with
      | zero => simp [h, pickAux]
      | succ n => simp only [List.filter_cons, decide_eq_true h, ite_true, pickAux]; split <;> apply ih
    · have tooBig : ¬ jsonArrayBytes (acc ++ [c]) ≤ limit :=
        fun fits => h (single_fits_if_append_fits limit acc c fits)
      cases count with
      | zero =>
        simp [h, pickAux]
        rw [ih]
        cases cs <;> simp [pickAux]
      | succ n => simpa [h,pickAux,tooBig] using ih (n+1) acc

/-! ## 出典要件

`sourceGroups` は、各外側の項目について「その項目に許可された ID の
うち少なくとも1つを引用する」条件を表す。ID の重複は `List.contains`
と同じく集合的に扱うので、同じ引用を複数項目で共有できる。 -/

def sourceGroupCovered (group cited : List Nat) : Prop :=
  ∃ id, id ∈ group ∧ id ∈ cited

def sourceGroupsCovered (groups : List (List Nat)) (cited : List Nat) : Prop :=
  ∀ group, group ∈ groups → sourceGroupCovered group cited

-- Executable, with zero-based positions matching requireSources.
def sourceGaps (cited : List Nat) : List (List Nat) → Nat → List Nat
  | [], _ => []
  | group :: rest, i =>
    let gaps := sourceGaps cited rest (i+1)
    if group.any (fun id => cited.contains id) then gaps else i :: gaps

theorem sourceGaps_nil_iff (cited : List Nat) (groups : List (List Nat)) (i : Nat) :
    sourceGaps cited groups i = [] ↔ sourceGroupsCovered groups cited := by
  induction groups generalizing i with
  | nil => simp [sourceGaps,sourceGroupsCovered]
  | cons g gs ih =>
    have hit : (g.any (fun id => cited.contains id)) = true ↔ sourceGroupCovered g cited := by
      simp [List.any_eq_true,sourceGroupCovered]
    have step : sourceGroupsCovered (g :: gs) cited ↔
        sourceGroupCovered g cited ∧ sourceGroupsCovered gs cited := by
      simp [sourceGroupsCovered]
    rw [step,sourceGaps]
    split
    · rename_i h
      simp [ih,hit.mp h]
    · rename_i h
      simp [mt hit.mpr h]

theorem sourceGroupsCovered_empty_outer (cited : List Nat) :
    sourceGroupsCovered [] cited := by
  intro group h
  simp at h

theorem sourceGroupsCovered_empty_group (groups : List (List Nat)) (tail : List Nat) :
    ¬ sourceGroupsCovered ([] :: groups) tail := by
  intro h
  obtain ⟨id, hid, _⟩ := h [] (by simp)
  simp at hid

theorem sourceGroupsCovered_mono {groups : List (List Nat)} {small large : List Nat}
    (hsub : ∀ id, id ∈ small → id ∈ large)
    (hsmall : sourceGroupsCovered groups small) :
    sourceGroupsCovered groups large := by
  intro group hg
  obtain ⟨id, hid, hsmallid⟩ := hsmall group hg
  exact ⟨id, hid, hsub id hsmallid⟩

theorem sourceGroupsCovered_no_subset_of_not_covered
    {groups : List (List Nat)} {small : List Nat}
    (hbad : ¬ sourceGroupsCovered groups small)
    {large : List Nat} (hsub : ∀ id, id ∈ large → id ∈ small) :
    ¬ sourceGroupsCovered groups large := by
  intro hlarge
  apply hbad
  exact sourceGroupsCovered_mono hsub hlarge

def sourceExclusive (groups : List (List Nat)) (cited : List Nat) (id : Nat) : Prop :=
  ∃ group, group ∈ groups ∧ id ∈ group ∧
    ∀ other, other ∈ group → other ∈ cited → other = id

def sourceRemove (cited : List Nat) (id : Nat) : List Nat :=
  cited.filter (fun other => other ≠ id)

theorem mem_sourceRemove_of_ne_of_mem {a b : Nat} {xs : List Nat}
    (hne : a ≠ b) (hm : a ∈ xs) : a ∈ sourceRemove xs b := by
  simp only [sourceRemove, List.mem_filter]
  exact ⟨hm, by simp [hne]⟩

theorem not_mem_sourceRemove_self (a : Nat) (xs : List Nat) :
    a ∉ sourceRemove xs a := by
  simp [sourceRemove]

theorem sourceGroupCovered_remove_iff (group cited : List Nat) (id : Nat) :
    sourceGroupCovered group (sourceRemove cited id) ↔
      sourceGroupCovered group cited ∧
        ¬ (id ∈ group ∧ ∀ other, other ∈ group → other ∈ cited → other = id) := by
  constructor
  · rintro ⟨other, hgroup, herase⟩
    refine ⟨?_, ?_⟩
    · exact ⟨other, hgroup, (List.mem_filter.mp herase).1⟩
    · intro hex
      have hne : other ≠ id := by
        intro heq
        subst other
        exact not_mem_sourceRemove_self id cited herase
      exact hne (hex.2 other hgroup (List.mem_filter.mp herase).1)
  · rintro ⟨hcovered, hnotexclusive⟩
    obtain ⟨other, hgroup, hcited⟩ := hcovered
    by_cases heq : other = id
    · subst other
      by_cases hcov : sourceGroupCovered group (sourceRemove cited id)
      · exact hcov
      · exfalso
        apply hnotexclusive
        refine ⟨hgroup, ?_⟩
        intro x hxgroup hxcited
        by_cases hne : x = id
        · exact hne
        · exact False.elim (hcov ⟨x, hxgroup,
            mem_sourceRemove_of_ne_of_mem hne hxcited⟩)
    · exact ⟨other, hgroup, mem_sourceRemove_of_ne_of_mem heq hcited⟩

theorem sourceGroupsCovered_remove_iff (groups : List (List Nat)) (cited : List Nat) (id : Nat) :
    sourceGroupsCovered groups (sourceRemove cited id) ↔
      sourceGroupsCovered groups cited ∧ ¬ sourceExclusive groups cited id := by
  constructor
  · intro herase
    refine ⟨sourceGroupsCovered_mono (fun x hx => (List.mem_filter.mp hx).1) herase, ?_⟩
    intro hex
    obtain ⟨group, hgroup, hid, hother⟩ := hex
    obtain ⟨other, hgroup', hcited⟩ := herase group hgroup
    exact (by
      have := sourceGroupCovered_remove_iff group cited id
      exact (this.mp ⟨other, hgroup', hcited⟩).2 ⟨hid, hother⟩)
  · rintro ⟨hcovered, hnotexclusive⟩ group hgroup
    exact (sourceGroupCovered_remove_iff group cited id).mpr
      ⟨hcovered group hgroup, by
        intro hex
        apply hnotexclusive
        exact ⟨group, hgroup, hex.1, hex.2⟩⟩

theorem sourceGroupsCovered_remove_preserves_iff (groups : List (List Nat)) (cited : List Nat) (id : Nat)
    (hcovered : sourceGroupsCovered groups cited) :
    sourceGroupsCovered groups (sourceRemove cited id) ↔ ¬ sourceExclusive groups cited id := by
  constructor
  · intro h
    exact (sourceGroupsCovered_remove_iff groups cited id).mp h |>.2
  · intro h
    exact (sourceGroupsCovered_remove_iff groups cited id).mpr ⟨hcovered, h⟩

def sourceGroupsIrredundant (groups : List (List Nat)) (cited : List Nat) : Prop :=
  sourceGroupsCovered groups cited ∧
    ∀ id, id ∈ cited → ¬ sourceGroupsCovered groups (sourceRemove cited id)

theorem sourceGroupsIrredundant_iff_exclusive (groups : List (List Nat)) (cited : List Nat)
    (hcovered : sourceGroupsCovered groups cited) :
    sourceGroupsIrredundant groups cited ↔
      ∀ id, id ∈ cited → sourceExclusive groups cited id := by
  simp only [sourceGroupsIrredundant]
  constructor
  · rintro ⟨_, hminimal⟩ id hid
    by_cases hex : sourceExclusive groups cited id
    · exact hex
    · exact False.elim (hminimal id hid
        ((sourceGroupsCovered_remove_preserves_iff groups cited id hcovered).mpr hex))
  · intro hex
    refine ⟨hcovered, ?_⟩
    intro id hid hafter
    exact (sourceGroupsCovered_remove_preserves_iff groups cited id hcovered).mp hafter
      (hex id hid)

/-! The reduction used by `sources.js`: singleton requirements force an ID;
groups already hit by a forced ID are not free search rows. -/

def sourceHasForced (forced group : List Nat) : Bool :=
  forced.any (fun id => group.contains id)

def sourceFreeGroup (forced group : List Nat) : Bool :=
  sourceHasForced forced group == false

def sourceFreeGroups (groups : List (List Nat)) (forced : List Nat) : List (List Nat) :=
  groups.filter (sourceFreeGroup forced)

def sourceFreeId (groups : List (List Nat)) (forced : List Nat) (id : Nat) : Prop :=
  ∃ group, group ∈ groups ∧ sourceFreeGroup forced group = true ∧ id ∈ group

theorem sourceForced_mem_of_singleton
    (groups : List (List Nat)) (cited : List Nat) (id : Nat)
    (hsingle : [id] ∈ groups)
    (hcovered : sourceGroupsCovered groups cited) : id ∈ cited := by
  obtain ⟨witness, hwg, hwc⟩ := hcovered [id] hsingle
  simp at hwg
  simpa [hwg] using hwc

theorem source_irredundant_forced_free
    (groups : List (List Nat)) (cited forced : List Nat) (hcovered : sourceGroupsCovered groups cited)
    (hirred : sourceGroupsIrredundant groups cited)
    (hsingle : ∀ id, id ∈ forced → [id] ∈ groups) :
    (∀ id, id ∈ forced → id ∈ cited) ∧
      (∀ id, id ∈ cited → id ∉ forced → sourceFreeId groups forced id) := by
  have hex : ∀ id, id ∈ cited → sourceExclusive groups cited id :=
    (sourceGroupsIrredundant_iff_exclusive groups cited hcovered).mp hirred
  constructor
  · intro id hid
    exact sourceForced_mem_of_singleton groups cited id
      (hsingle id hid) hcovered
  · intro id hid hnotforced
    obtain ⟨group, hgroup, hidgroup, hexclusive⟩ := hex id hid
    have hfree : sourceFreeGroup forced group := by
      by_cases hhas : sourceHasForced forced group = true
      · obtain ⟨fid, hfid, hfg⟩ := List.any_eq_true.mp hhas
        have hfinc : fid ∈ cited := sourceForced_mem_of_singleton groups cited fid
          (hsingle fid hfid) hcovered
        have heq : fid = id := hexclusive fid (by simpa using hfg) hfinc
        exact False.elim (hnotforced (heq ▸ hfid))
      · simp [sourceFreeGroup, hhas]
    exact ⟨group, hgroup, hfree, hidgroup⟩

theorem sourceCovered_by_forced_or_free
    (groups : List (List Nat)) (forced freeCited : List Nat)
    (hrows : ∀ group, group ∈ groups →
      (∃ id, id ∈ forced ∧ id ∈ group) ∨
      group ∈ sourceFreeGroups groups forced)
    (hfree : sourceGroupsCovered (sourceFreeGroups groups forced) freeCited) :
    sourceGroupsCovered groups (forced ++ freeCited) := by
  intro group hgroup
  rcases hrows group hgroup with ⟨id, hforced, hgroupid⟩ | hfreegroup
  · exact ⟨id, hgroupid, by simp [hforced]⟩
  · obtain ⟨id, hidgroup, hidcited⟩ := hfree group hfreegroup
    exact ⟨id, hidgroup, by simp [hidcited]⟩

theorem sourceIrredundant_forced_free_of_irredundant
    (groups : List (List Nat)) (forced freeCited : List Nat)
    (hrows : ∀ group, group ∈ groups →
      (∃ id, id ∈ forced ∧ id ∈ group) ∨
      group ∈ sourceFreeGroups groups forced)
    (hsingle : ∀ id, id ∈ forced → [id] ∈ groups)
    (hfreecovered : sourceGroupsCovered (sourceFreeGroups groups forced) freeCited)
    (hfreeirred : sourceGroupsIrredundant (sourceFreeGroups groups forced) freeCited)
    (hdisjoint : ∀ id, id ∈ forced → id ∉ freeCited) :
    sourceGroupsIrredundant groups (forced ++ freeCited) := by
  have hcovered : sourceGroupsCovered groups (forced ++ freeCited) :=
    sourceCovered_by_forced_or_free groups forced freeCited hrows hfreecovered
  refine (sourceGroupsIrredundant_iff_exclusive groups (forced ++ freeCited) hcovered).mpr ?_
  intro id hid
  rcases (by simpa only [List.mem_append] using hid) with hforced | hfree
  · refine ⟨[id], hsingle id hforced, by simp, ?_⟩
    intro other hother hjoined
    simp at hother
    subst other
    rcases (by simpa only [List.mem_append] using hjoined) with hforced' | hfree'
    · rfl
    · exact False.elim (hdisjoint id hforced hfree')
  · have hfreeexclusive : sourceExclusive (sourceFreeGroups groups forced) freeCited id :=
      (sourceGroupsIrredundant_iff_exclusive
        (sourceFreeGroups groups forced) freeCited
        hfreecovered).mp hfreeirred id hfree
    obtain ⟨group, hgroupfree, hidgroup, hexclusive⟩ := hfreeexclusive
    have hgroup : group ∈ groups := (List.mem_filter.mp hgroupfree).1
    have hfreeflag : sourceFreeGroup forced group = true :=
      (List.mem_filter.mp hgroupfree).2
    refine ⟨group, hgroup, hidgroup, ?_⟩
    intro other hother hjoined
    have hnotforced : other ∉ forced := by
      intro hotherforced
      have hhas : sourceHasForced forced group = true := by
        apply List.any_eq_true.mpr
        exact ⟨other, hotherforced, by simpa using hother⟩
      simp [sourceFreeGroup, hhas] at hfreeflag
    rcases (by simpa only [List.mem_append] using hjoined) with hforced' | hfree'
    · exact False.elim (hnotforced hforced')
    · exact hexclusive other hother hfree'

/-! A tiny executable mask reference for the arithmetic cross-check. Bit `2^i`
is ID `i+1`; this deliberately models only finite candidate enumeration and
cost comparison, not JSON serialization or authorization. -/

def sourceMaskCovered (groups : List Nat) (mask : Nat) : Bool :=
  groups.all (fun group => mask &&& group != 0)

def sourceMaskIrredundant (groups : List Nat) (mask : Nat) : Bool :=
  let necessary := groups.foldl (fun acc group =>
    let hit := mask &&& group
    if hit != 0 && (hit &&& (hit - 1)) == 0 then acc ||| hit else acc) 0
  sourceMaskCovered groups mask && necessary == mask

def sourceMaskCost (costs : List Nat) (mask : Nat) : Nat := costs.getD mask 0

def sourceMaskBest (groups costs : List Nat) (limit bits maxItems : Nat) : Option Nat :=
  (List.range (2 ^ bits)).foldl (fun best mask =>
    let size := (List.range bits).countP (fun i => mask.testBit i)
    if size ≤ maxItems && sourceMaskIrredundant groups mask && sourceMaskCost costs mask ≤ limit then
      match best with
      | none => some mask
      | some old => if sourceMaskCost costs mask < sourceMaskCost costs old then some mask else best
    else best) none

theorem sourceMask_case_three_ids :
    sourceMaskBest [3, 6, 5] [0, 9, 8, 7, 6, 2, 4, 99] 10 3 3 = some 5 := by
  decide

-- Counting rows or citations alone is neither necessary nor sufficient.
theorem source_count_not_necessary :
    sourceGroupsCovered [[1], [1]] [1] ∧ [1].length < [[1], [1]].length := by
  constructor
  · intro group hg
    simp at hg
    rcases hg with rfl | rfl <;> exact ⟨1, by simp, by simp⟩
  · decide

theorem source_count_not_sufficient :
    ¬ sourceGroupsCovered [[1], [2]] [1, 3] ∧ [1, 3].length = [[1], [2]].length := by
  constructor
  · intro h
    have hh := h [2] (by simp)
    rcases hh with ⟨id, hid, hcited⟩
    simp at hid hcited
    omega
  · decide

-- A set with no removable ID need not have the fewest IDs.
theorem source_irredundant_not_shortest :
    sourceGroupsIrredundant [[1, 3], [2, 3]] [1, 2] ∧
    sourceGroupsCovered [[1, 3], [2, 3]] [3] ∧ [3].length < [1, 2].length := by
  refine ⟨⟨?_, ?_⟩, ?_, by decide⟩
  · rw [← sourceGaps_nil_iff _ _ 0]
    decide
  · intro id h
    simp at h
    rcases h with rfl | rfl <;> rw [← sourceGaps_nil_iff _ _ 0] <;> decide
  · rw [← sourceGaps_nil_iff _ _ 0]
    decide

/-! ## 有限の送信可能列と最小費用 -/

def orderedSubseqs : List α → List (List α)
  | [] => [[]]
  | x :: xs => (orderedSubseqs xs).map (List.cons x) ++ orderedSubseqs xs

theorem orderedSubseqs_mem_iff (xs ys : List α) :
    ys ∈ orderedSubseqs xs ↔ ys.Sublist xs := by
  induction xs generalizing ys with
  | nil => simp [orderedSubseqs]
  | cons x xs ih =>
    constructor
    · intro h
      change ys ∈ (orderedSubseqs xs).map (List.cons x) ++ orderedSubseqs xs at h
      rcases List.mem_append.mp h with h | h
      · obtain ⟨zs, hz, heq⟩ := List.mem_map.mp h
        rw [← heq]
        exact List.Sublist.cons_cons x ((ih zs).mp hz)
      · exact List.Sublist.cons x ((ih ys).mp h)
    · intro h
      rw [List.sublist_cons_iff] at h
      rcases h with h | ⟨zs, heq, hz⟩
      · change ys ∈ (orderedSubseqs xs).map (List.cons x) ++ orderedSubseqs xs
        exact List.mem_append_right _ ((ih ys).mpr h)
      · change ys ∈ (orderedSubseqs xs).map (List.cons x) ++ orderedSubseqs xs
        rw [heq]
        exact List.mem_append_left _ (List.mem_map.mpr ⟨zs, (ih zs).mpr hz, rfl⟩)

def sourceFeasible (sent cited : List Nat) (requirements : List (List Nat))
    (limit : Nat) (cost : List Nat → Nat) : Prop :=
  cited.Sublist sent ∧ sourceGroupsCovered requirements cited ∧
    sourceGroupsIrredundant requirements cited ∧ cost cited ≤ limit

noncomputable def sourceFeasibleLists (sent : List Nat) (requirements : List (List Nat))
    (limit : Nat) (cost : List Nat → Nat) : List (List Nat) :=
  by
    classical
    exact (orderedSubseqs sent).filter (fun cited =>
      decide (sourceGroupsCovered requirements cited ∧
        sourceGroupsIrredundant requirements cited ∧ cost cited ≤ limit))

noncomputable def sourceBest? (sent : List Nat) (requirements : List (List Nat))
    (limit : Nat) (cost : List Nat → Nat) : Option (List Nat) :=
  (sourceFeasibleLists sent requirements limit cost).minOn? cost

theorem sourceFeasibleLists_mem_iff (sent : List Nat) (requirements : List (List Nat))
    (limit : Nat) (cost : List Nat → Nat) (cited : List Nat) :
    cited ∈ sourceFeasibleLists sent requirements limit cost ↔
      cited.Sublist sent ∧ sourceGroupsCovered requirements cited ∧
        sourceGroupsIrredundant requirements cited ∧ cost cited ≤ limit := by
  simp [sourceFeasibleLists, orderedSubseqs_mem_iff]

theorem sourceBest?_none_iff (sent : List Nat) (requirements : List (List Nat))
    (limit : Nat) (cost : List Nat → Nat) :
    sourceBest? sent requirements limit cost = none ↔
      ¬ ∃ cited, sourceFeasible sent cited requirements limit cost := by
  unfold sourceBest?
  rw [show (sourceFeasibleLists sent requirements limit cost).minOn? cost = none ↔
      sourceFeasibleLists sent requirements limit cost = [] by
        cases sourceFeasibleLists sent requirements limit cost <;> simp [List.minOn?]]
  constructor
  · intro hempty ⟨cited, hc⟩
    have : cited ∈ sourceFeasibleLists sent requirements limit cost :=
      (sourceFeasibleLists_mem_iff sent requirements limit cost cited).mpr hc
    simp [hempty] at this
  · intro hn
    by_cases hnil : sourceFeasibleLists sent requirements limit cost = []
    · exact hnil
    · obtain ⟨head, hhead⟩ := List.exists_mem_of_ne_nil _ hnil
      exact False.elim (hn ⟨head,
        (sourceFeasibleLists_mem_iff sent requirements limit cost head).mp hhead⟩)

theorem sourceBest?_optimal {sent : List Nat} {requirements : List (List Nat)}
    {limit : Nat} {cost : List Nat → Nat} {winner : List Nat}
    (hbest : sourceBest? sent requirements limit cost = some winner) :
    sourceFeasible sent winner requirements limit cost ∧
      ∀ cited, sourceFeasible sent cited requirements limit cost → cost winner ≤ cost cited := by
  have hmem : winner ∈ sourceFeasibleLists sent requirements limit cost :=
    List.minOn?_mem hbest
  refine ⟨(sourceFeasibleLists_mem_iff sent requirements limit cost winner).mp hmem, ?_⟩
  intro cited hc
  have hcited : cited ∈ sourceFeasibleLists sent requirements limit cost :=
    (sourceFeasibleLists_mem_iff sent requirements limit cost cited).mpr hc
  have hle := List.apply_get_minOn?_le_of_mem (f := cost) hcited
  rw [List.get_minOn? (List.ne_nil_of_mem hmem)] at hle
  rw [List.minOn_eq_of_minOn?_eq_some hbest] at hle
  exact hle

theorem pickBudget_without_oversize (maxCount maxBytes : Nat) (xs : List Candidate) :
    pickBudget maxCount maxBytes (xs.filter (fun c => decide (jsonArrayBytes [c] ≤ maxBytes))) =
      pickBudget maxCount maxBytes xs := by
  simp [pickBudget,pickAux_without_oversize]

end KamiPromptContext
