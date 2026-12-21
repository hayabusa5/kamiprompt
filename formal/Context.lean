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

theorem pickBudget_without_oversize (maxCount maxBytes : Nat) (xs : List Candidate) :
    pickBudget maxCount maxBytes (xs.filter (fun c => decide (jsonArrayBytes [c] ≤ maxBytes))) =
      pickBudget maxCount maxBytes xs := by
  simp [pickBudget,pickAux_without_oversize]

end KamiPromptContext
