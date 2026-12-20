/-! 採用・却下・必須条件を分けた候補統合の小さな形式化。

このファイルは制作データを含まない。番号は出所・項目・値の区別に使う。
-/
structure Item where
  id : Nat
  key : Nat
  value : Nat
  deriving DecidableEq, Repr

def selected (adopted rejected : List Nat) (c : Item) : Bool :=
  decide (c.id ∈ adopted ∧ c.id ∉ rejected)

def fresh (blocked : List Nat) : List Item → List Item
  | [] => []
  | c :: cs => if c.key ∈ blocked then fresh blocked cs
               else c :: fresh (c.key :: blocked) cs

def integrate (required choices : List Item) (adopted rejected : List Nat) : List Item :=
  required ++ fresh (required.map Item.key) (choices.filter (selected adopted rejected))

theorem required_preserved (rs cs : List Item) (a r : List Nat) :
    (integrate rs cs a r).take rs.length = rs := by
  simp [integrate]

theorem fresh_origin (xs : List Item) (blocked : List Nat) (c : Item)
    (h : c ∈ fresh blocked xs) : c ∈ xs ∧ c.key ∉ blocked := by
  induction xs generalizing blocked with
  | nil => simp [fresh] at h
  | cons x xs ih =>
    simp only [fresh] at h
    split at h
    · obtain ⟨hm, hb⟩ := ih _ h
      exact ⟨List.mem_cons_of_mem _ hm, hb⟩
    · rename_i free
      rcases List.mem_cons.mp h with hx | ht
      · subst c
        exact ⟨by simp, free⟩
      · obtain ⟨hm, hb⟩ := ih _ ht
        exact ⟨List.mem_cons_of_mem _ hm, fun bad => hb (List.mem_cons_of_mem _ bad)⟩

theorem keys_once (xs : List Item) (blocked : List Nat) :
    ((fresh blocked xs).map Item.key).Nodup := by
  induction xs generalizing blocked with
  | nil => simp [fresh]
  | cons x xs ih =>
    rw [fresh]
    split
    · exact ih _
    · rw [List.map_cons, List.nodup_cons]
      refine ⟨?_, ih _⟩
      intro h
      obtain ⟨c, hc, heq⟩ := List.mem_map.mp h
      exact (fresh_origin _ _ _ hc).2 (by simp [heq])

theorem only_adopted (rs cs : List Item) (a r : List Nat) (c : Item)
    (h : c ∈ integrate rs cs a r) :
    c ∈ rs ∨ (c ∈ cs ∧ c.id ∈ a ∧ c.id ∉ r ∧ c.key ∉ rs.map Item.key) := by
  rcases List.mem_append.mp h with hr | hc
  · exact Or.inl hr
  · obtain ⟨hmem, free⟩ := fresh_origin _ _ _ hc
    simp [selected] at hmem
    exact Or.inr ⟨hmem.1, hmem.2.1, hmem.2.2, free⟩

theorem rejected_absent (rs cs : List Item) (a r : List Nat) (i : Nat)
    (rejected : i ∈ r) (separate : i ∉ rs.map Item.id) :
    i ∉ (integrate rs cs a r).map Item.id := by
  intro h
  obtain ⟨c, hc, hi⟩ := List.mem_map.mp h
  rcases only_adopted _ _ _ _ _ hc with hr | ha
  · exact separate (List.mem_map.mpr ⟨c, hr, hi⟩)
  · exact ha.2.2.1 (hi.symm ▸ rejected)

-- 候補を間引いても、有効な採用候補をすべて残す限り統合結果は同じ。
theorem projection_safe (rs cs : List Item) (a r : List Nat) (keep : Item → Bool)
    (h : ∀ c, selected a r c = true → keep c = true) :
    integrate rs (cs.filter keep) a r = integrate rs cs a r := by
  have masks : (fun c => selected a r c && keep c) = selected a r := by
    funext c
    cases hs : selected a r c with
    | false => simp
    | true => simp [h c hs]
  simp only [integrate, List.filter_filter, masks]

def rows (xs : List Item) := xs.map (fun x => [x.id, x.key, x.value])
def subsets : List Nat → List (List Nat)
  | [] => [[]]
  | x :: xs => let tail := subsets xs
               tail ++ tail.map (x :: ·)

#print axioms required_preserved
#print axioms fresh_origin
#print axioms keys_once
#print axioms only_adopted
#print axioms rejected_absent
#print axioms projection_safe

def main : IO Unit := do
  let choices : List Item := [⟨1,1,11⟩, ⟨2,1,12⟩, ⟨3,2,21⟩, ⟨4,3,21⟩]
  let ids := subsets (choices.map Item.id)
  for rs in [[], [⟨5,1,10⟩], [⟨5,1,10⟩, ⟨6,3,30⟩]] do
    for cs in [choices, choices.reverse] do
      for a in ids do
        for r in ids do
          IO.println s!"items [{rows rs},{rows cs},{a},{r},{rows (integrate rs cs a r)}]"
