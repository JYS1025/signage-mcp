import Foundation
import Vision

// Data enters via stdin. Never open customer paths or write recognized text to a file.
struct Line: Codable {
    let text: String
    let confidence: Float
    let bounds: [Double]
}

struct Descriptor: Codable {
    let revision: Int
    let count: Int
    let data: Data
}

@main
struct SignageOCR {
    static func main() {
        do {
            let input = FileHandle.standardInput.readDataToEndOfFile()
            guard input.count <= 4 * 1024 * 1024, input.starts(with: [137,80,78,71,13,10,26,10]) else { exit(2) }
            let handler = VNImageRequestHandler(data: input, options: [:])
            if CommandLine.arguments.dropFirst().elementsEqual(["--features"]) {
                let features = VNGenerateImageFeaturePrintRequest()
                // Preserve both edges of a long sign, including any logo.
                features.imageCropAndScaleOption = .scaleFit
                if #available(macOS 14.0, *) {
                    features.revision = VNGenerateImageFeaturePrintRequestRevision2
                } else {
                    features.revision = VNGenerateImageFeaturePrintRequestRevision1
                }
                try handler.perform([features])
                guard let result = features.results?.first, result.elementType == .float,
                      result.elementCount > 0, result.elementCount <= 4096,
                      result.data.count == result.elementCount * 4 else { exit(5) }
                let vector = Descriptor(revision: features.revision, count: result.elementCount, data: result.data)
                FileHandle.standardOutput.write(try JSONEncoder().encode(vector))
                return
            }
            guard CommandLine.arguments.count == 1 else { exit(2) }
            let recognition = VNRecognizeTextRequest()
            recognition.recognitionLevel = .accurate
            recognition.usesLanguageCorrection = false
            let languages = try recognition.supportedRecognitionLanguages()
            guard languages.contains("ko-KR") else { exit(3) }
            recognition.recognitionLanguages = ["ko-KR", "en-US"].filter { languages.contains($0) }
            recognition.minimumTextHeight = 0.035
            try handler.perform([recognition])
            let lines: [Line] = (recognition.results ?? []).prefix(80).compactMap { observation in
                guard let match = observation.topCandidates(1).first else { return nil }
                let r = observation.boundingBox
                return Line(text: String(match.string.prefix(200)), confidence: match.confidence,
                            bounds: [max(0,r.minX), max(0,1-r.maxY), min(1,r.maxX)-max(0,r.minX), min(1,r.maxY)-max(0,r.minY)])
            }
            let output = try JSONEncoder().encode(lines)
            FileHandle.standardOutput.write(output)
        } catch { exit(4) }
    }
}
