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

example :
    pickBudget 2 5
      (pickBudget 2 5 [⟨1, "1"⟩, ⟨2, "22"⟩] ++ [⟨3, "3"⟩]) =
      pickBudget 2 5 ([⟨1, "1"⟩, ⟨2, "22"⟩] ++ [⟨3, "3"⟩]) := by
  exact pickBudget_prefix_append 2 5 _ _

-- Canonical JSON objects, with the same UTF-8 spelling used by the JS encoder.
def hints : List Candidate := [
  ⟨1, "{\"id\":1,\"source\":\"human\",\"text\":\"ascii\"}"⟩,
  ⟨2, "{\"id\":2,\"source\":\"human\",\"text\":\"引用符 \\\" と\\\\\"}"⟩,
  ⟨3, "{\"id\":3,\"source\":\"human\",\"text\":\"日本語\"}"⟩,
  ⟨4, "{\"id\":4,\"source\":\"human\",\"text\":\"😀😀😀\"}"⟩,
  ⟨5, "{\"id\":5,\"source\":\"human\",\"text\":\"tail\"}"⟩,
  ⟨6, "{\"id\":6,\"source\":\"human\",\"text\":\"a\\nb\"}"⟩,
  ⟨7, "{\"id\":7,\"source\":\"human\",\"text\":\"これは長い日本語の候補です\"}"⟩]

def main : IO Unit := do
  for cs in [hints, hints.reverse] do
    for n in [0:8] do
      for limit in [0:401] do
        let selected := pickBudget n limit cs
        IO.println s!"pack [{cs.map Candidate.id},{n},{limit},{selected.map Candidate.id},{jsonArrayBytes selected}]"
  let xs := [1,2,3]
  for i in [0:3] do
    for j in [0:3] do
      for k in [0:3] do
        let votes := [i,j,k]
        let value := fun (id : Nat) => votes[id-1]?.getD 2
        let yes := fun id => value id == 1
        let failed := fun id => value id == 2
        IO.println s!"votes [{votes},{chooseOne xs yes failed},{chooseMany xs yes failed}]"
