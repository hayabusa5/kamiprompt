import Context
open KamiPromptContext

#print axioms pickAux_budget
#print axioms pickBudget_budget
#print axioms pickAux_count
#print axioms pick_count
#print axioms pickAux_sublist
#print axioms pickBudget_sublist
#print axioms pick_mem_allowed
#print axioms selected_required
#print axioms selected_budget
#print axioms selected_allowed
#print axioms chooseOne_good
#print axioms chooseOne_good_length
#print axioms chooseOne_good_only
#print axioms chooseOne_bad
#print axioms chooseMany_failed
#print axioms chooseMany_sublist
#print axioms many_budget_origin
#print axioms tailBytes_append_mono
#print axioms jsonArrayBytes_append_mono
#print axioms jsonArrayBytes_prefix_single
#print axioms pickAux_identity
#print axioms pickBudget_idempotent
#print axioms pick_output_min_length
#print axioms pick_output_is_minimal
#print axioms pickAux_append
#print axioms pickBudget_append
#print axioms pickBudget_prefix_append
#print axioms separate_packing_counterexample
#print axioms tailBytes_last
#print axioms single_fits_if_append_fits
#print axioms pickAux_without_oversize
#print axioms pickBudget_without_oversize
#print axioms sourceGroupsCovered_empty_outer
#print axioms sourceGroupsCovered_empty_group
#print axioms sourceGroupsCovered_mono
#print axioms sourceGroupsCovered_no_subset_of_not_covered
#print axioms mem_sourceRemove_of_ne_of_mem
#print axioms not_mem_sourceRemove_self
#print axioms sourceGroupCovered_remove_iff
#print axioms sourceGroupsCovered_remove_iff
#print axioms sourceGroupsCovered_remove_preserves_iff
#print axioms sourceGroupsIrredundant_iff_exclusive
#print axioms source_count_not_necessary
#print axioms source_count_not_sufficient
#print axioms sourceGaps_nil_iff
#print axioms source_irredundant_not_shortest
#print axioms orderedSubseqs_mem_iff
#print axioms sourceFeasibleLists_mem_iff
#print axioms sourceBest?_none_iff
#print axioms sourceBest?_optimal
#print axioms sourceForced_mem_of_singleton
#print axioms source_irredundant_forced_free
#print axioms sourceCovered_by_forced_or_free
#print axioms sourceIrredundant_forced_free_of_irredundant
#print axioms sourceMask_case_three_ids
#print axioms planAux_sublist
#print axioms planAux_count
#print axioms planAux_usage
#print axioms planContext_required
#print axioms planContext_selected_sublist
#print axioms planContext_success_usage
#print axioms planContext_required_too_large
#print axioms planAux_maxItems
#print axioms planContext_maxItems
#print axioms planAux_replay
#print axioms planContext_replay
#print axioms planContext_minimum
#print axioms planAux_append
#print axioms planContext_prefix_append
#print axioms planAux_at_capacity
#print axioms planAux_maxItems_take
#print axioms planContext_maxItems_take
#print axioms planContext_maxItems_prefix_stable
#print axioms planContext_relaxed_limit_counterexample
#print axioms planContext_relaxed_limit_can_shrink

example :
    pickBudget 2 5
      (pickBudget 2 5 [⟨1, "1"⟩, ⟨2, "22"⟩] ++ [⟨3, "3"⟩]) =
      pickBudget 2 5 ([⟨1, "1"⟩, ⟨2, "22"⟩] ++ [⟨3, "3"⟩]) := by
  exact pickBudget_prefix_append 2 5 _ _

example :
    (planContext 4 1 2 [⟨1, "r"⟩] [⟨2, "a"⟩, ⟨3, "b"⟩]
      (fun xs => xs.length)).ok = true := by decide

example :
    (planContext 0 0 2 [⟨1, "r"⟩] [] (fun xs => xs.length)).ok = false := by
  decide

example : sourceGroupsCovered [] [99] := by
  exact sourceGroupsCovered_empty_outer _

example : ¬ sourceGroupsCovered [[1, 2], []] [1, 2] := by
  intro h
  have hh := h [] (by simp)
  rcases hh with ⟨id, hid, _⟩
  simp at hid

example : sourceGroupsCovered [[1], [1, 2]] [1] := by
  intro group hg
  simp at hg
  rcases hg with rfl | rfl <;> exact ⟨1, by simp, by simp⟩

example : sourceGroupsIrredundant [[1], [1, 2]] [1] := by
  refine ⟨?_, ?_⟩
  · intro group hg
    simp at hg
    rcases hg with rfl | rfl <;> exact ⟨1, by simp, by simp⟩
  intro id hid
  simp at hid
  subst id
  intro h
  have := h [1] (by simp)
  rcases this with ⟨x, hx, hrem⟩
  have : x = 1 := by simpa using hx
  subst x
  exact not_mem_sourceRemove_self 1 [1] hrem

example : [1, 3] ∈ orderedSubseqs [1, 2, 3] := by
  rw [orderedSubseqs_mem_iff]
  exact List.Sublist.cons_cons 1
    (List.Sublist.cons 2 (List.Sublist.cons_cons 3 List.Sublist.slnil))

-- Canonical JSON objects, with the same UTF-8 spelling used by the JS encoder.
def hints : List Candidate := [
  ⟨1, "{\"id\":1,\"source\":\"human\",\"text\":\"ascii\"}"⟩,
  ⟨2, "{\"id\":2,\"source\":\"human\",\"text\":\"引用符 \\\" と\\\\\"}"⟩,
  ⟨3, "{\"id\":3,\"source\":\"human\",\"text\":\"日本語\"}"⟩,
  ⟨4, "{\"id\":4,\"source\":\"human\",\"text\":\"😀😀😀\"}"⟩,
  ⟨5, "{\"id\":5,\"source\":\"human\",\"text\":\"tail\"}"⟩,
  ⟨6, "{\"id\":6,\"source\":\"human\",\"text\":\"a\\nb\"}"⟩,
  ⟨7, "{\"id\":7,\"source\":\"human\",\"text\":\"これは長い日本語の候補です\"}"⟩]

-- The first element encodes the fixed projection, followed by zero or more
-- already-serialized optional hints. A second meter can decrease on append.
def fixed : Candidate :=
  ⟨42, "{\"input\":\"依頼\",\"required\":[{\"id\":42,\"key\":\"制約\",\"value\":\"必ず残す\"}]}"⟩

def wireCost (synthetic : Bool) (xs : List Candidate) : Nat :=
  let n := match xs with
    | [] => 0
    | [header] => header.bytes
    | header :: refs => header.bytes + ",\"references\":".utf8ByteSize + jsonArrayBytes refs
  if synthetic then (n * 7) % 113 else n

def main : IO Unit := do
  IO.println s!"source-mask [{sourceMaskBest [3,6,5] [0,9,8,7,6,2,4,99] 10 3 3},{sourceMaskCost [0,9,8,7,6,2,4,99] 5}]"
  let sourceCosts : List (List Nat) := [[0,5,2,8,4,1,7,9],[0,3,9,2,8,6,1,7]]
  for left in [1:8] do
    for right in [1:8] do
      for ti in [0:2] do
        for limit in [2,4,9] do
          for cap in [1,2] do
            let costs := sourceCosts[ti]!
            let best := sourceMaskBest [left,right] costs limit 3 cap
            IO.println s!"source-grid [{left},{right},{ti},{limit},{cap},{best.getD 999},{sourceMaskCost costs (best.getD 999)}]"
  -- Each group and each sent/cited set ranges over the subsets of three IDs.
  let sets : List (List Nat) := [[],[1],[2],[3],[1,2],[1,3],[2,3],[1,2,3]]
  let mut groupLists : List (List (List Nat)) := [[]]
  for _ in [0:3] do
    groupLists := groupLists.flatMap (fun gs => sets.map (fun g => g :: gs))
    for gs in groupLists do
      for sent in sets do
        for cited in sets do
          if cited.all (fun id => sent.contains id) then
            IO.println s!"sources [{gs},{sent},{cited},{sourceGaps sent gs 0},{sourceGaps cited gs 0}]"
  for cs in [hints, hints.reverse] do
    for n in [0:8] do
      for limit in [0:401] do
        let selected := pickBudget n limit cs
        IO.println s!"pack [{cs.map Candidate.id},{n},{limit},{selected.map Candidate.id},{jsonArrayBytes selected}]"
      for synthetic in [false, true] do
        let stop := if synthetic then 114 else 513
        for reserve in [0, 11] do
          for allowance in [0:stop] do
            let limit := allowance + reserve
            let p := planContext limit reserve n [fixed] cs (wireCost synthetic)
            IO.println s!"plan [{cs.map Candidate.id},{n},{synthetic},{limit},{reserve},{p.ok},{p.selected.map Candidate.id},{p.usage}]"
  let xs := [1,2,3]
  for i in [0:3] do
    for j in [0:3] do
      for k in [0:3] do
        let votes := [i,j,k]
        let value := fun (id : Nat) => votes[id-1]?.getD 2
        let yes := fun id => value id == 1
        let failed := fun id => value id == 2
        IO.println s!"votes [{votes},{chooseOne xs yes failed},{chooseMany xs yes failed}]"
