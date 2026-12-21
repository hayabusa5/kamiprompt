// 検索のみを調べる。端末内にモデルがなければ取得せず終了する。
import Foundation
import NaturalLanguage
import Accelerate
import CryptoKit

struct Input: Decodable {
    let memos: [String]
    let queries: [String]
}
struct Order: Encodable {
    let mean: [Int]
    let tokens: [Int]
}
struct Report: Encodable {
    let inputHash: String
    let revision: Int
    let dimension: Int
    let loadMs: Double
    let memoMs: Double
    let lookupMs: Double
    let rows: [Order]
}
func elapsed(_ t: UInt64) -> Double { Double(DispatchTime.now().uptimeNanoseconds - t)/1e6 }
func norm(_ v: [Double]) -> [Double] {
    let size = sqrt(vDSP.dot(v,v))
    guard size > 0 && size.isFinite else { exit(4) }
    return v.map { $0 / size }
}
struct Representation {
    let mean: [Double]
    let units: [[Double]]
    init(_ s: String, _ model: NLContextualEmbedding) throws {
        let e = try model.embeddingResult(for: s,language: .japanese)
        var vectors = [[Double]](), sum = [Double](repeating:0,count:model.dimension)
        e.enumerateTokenVectors(in:s.startIndex..<s.endIndex) { vec, _ in
            guard vec.count == sum.count else { return false }
            vDSP.add(vec,sum,result:&sum)
            vectors.append(norm(vec))
            return true
        }
        guard !vectors.isEmpty else { exit(5) }
        self.mean = norm(sum)
        self.units = vectors
    }
}
func rank(_ scores:[Double]) -> [Int] {
    scores.indices.sorted {a,b in scores[a] == scores[b] ? a<b : scores[a]>scores[b]}
}
let t0=DispatchTime.now().uptimeNanoseconds
guard let model=NLContextualEmbedding(language:.japanese), model.hasAvailableAssets else { exit(2) }
try model.load()
let setup=elapsed(t0)
while let line=readLine(){
    let digest=SHA256.hash(data:Data(line.utf8)).map{String(format:"%02x",$0)}.joined()
    let input=try JSONDecoder().decode(Input.self,from:Data(line.utf8))
    guard !input.memos.isEmpty && !input.queries.isEmpty else {exit(3)}
    let t1=DispatchTime.now().uptimeNanoseconds
    let corpus=try input.memos.map{try Representation($0,model)}
    let indexMs=elapsed(t1)
    let t2=DispatchTime.now().uptimeNanoseconds
    let rows=try input.queries.map { s in
        let q=try Representation(s,model)
        let mean=corpus.map{d in vDSP.dot(d.mean,q.mean)}
        let tokens=corpus.map{d in
            q.units.reduce(0.0){sum,term in
                sum + d.units.reduce(-1.0){best,item in max(best,vDSP.dot(term,item))}
            }
        }
        return Order(mean:rank(mean),tokens:rank(tokens))
    }
    let out=Report(inputHash:digest,revision:model.revision,dimension:model.dimension,
                   loadMs:setup,memoMs:indexMs,lookupMs:elapsed(t2),rows:rows)
    let encoder=JSONEncoder()
    encoder.outputFormatting=[.sortedKeys]
    FileHandle.standardOutput.write(try encoder.encode(out)+Data([10]))
}
