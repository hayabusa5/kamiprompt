// One fresh on-device session per synthetic prompt. Keep failed attempts visible.
import Foundation
import FoundationModels

struct Job: Decodable {
    let id: String
    let prompt: String
}
struct Sample: Encodable {
    let id: String
    let inputTokens: Int
    let outputTokens: Int
    let seconds: Double
    let output: String
    let failure: String?
}
func log(_ line: String) {
    FileHandle.standardError.write(Data((line + "\n").utf8))
}
do {
    let model = SystemLanguageModel.default
    guard model.isAvailable else {
        log("The on-device model is unavailable (\(model.availability)).")
        exit(1)
    }
    let jobs = try JSONDecoder().decode([Job].self, from: FileHandle.standardInput.readDataToEndOfFile())
    let encoder = JSONEncoder()
    encoder.outputFormatting = .sortedKeys
    for job in jobs {
        let input = try await model.tokenCount(for: job.prompt)
        let session = LanguageModelSession(model: model)
        let start = Date()
        var answer = ""
        var failure: String?
        do {
            let result = try await session.respond(to: job.prompt,
                options: GenerationOptions(sampling: .greedy, maximumResponseTokens: 216))
            if result.content.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                failure = "Empty response"
            } else {
                answer = result.content
            }
        } catch {
            // Log details locally. Only a short error identifier enters the archive.
            failure = "\(type(of: error))/\((error as NSError).code)"
            log("\(job.id) failed — \(String(describing: error).prefix(220))")
        }
        let elapsed = Date().timeIntervalSince(start)
        let outputCount = answer.isEmpty ? 0 : try await model.tokenCount(for: answer)
        let sample = Sample(id: job.id, inputTokens: input, outputTokens: outputCount,
            seconds: (elapsed * 1000).rounded() / 1000, output: answer, failure: failure)
        let line = try encoder.encode(sample)
        FileHandle.standardOutput.write(line + Data("\n".utf8))
        log("\(job.id)  \(input) input tokens")
    }
} catch {
    log("Measurement stopped — \(error)")
    exit(1)
}
