import json
from flask import Flask, request, jsonify
from flask_cors import CORS
import google.generativeai as genai
import numpy as np

app = Flask(__name__)
CORS(app)

# ── Sentence transformer for vector embeddings ──────
# Loaded once when server starts
from sentence_transformers import SentenceTransformer
model = SentenceTransformer('all-MiniLM-L6-v2')
print("✅ Vector embedding model loaded!")

def cosine_similarity(vec1, vec2):
    """Calculate how similar two vectors are (0 to 1)"""
    dot = np.dot(vec1, vec2)
    norm = np.linalg.norm(vec1) * np.linalg.norm(vec2)
    return float(dot / norm) if norm != 0 else 0.0

@app.route('/score', methods=['POST'])
def score():
    data = request.json

    goal        = data.get('goal', '')
    video_title = data.get('video_title', '')
    distracted_time = data.get('distracted_time', 0)
    api_key     = data.get('api_key', '')  # ← user's own key

    if not goal or not video_title:
        return jsonify({"error": "Missing data"}), 400

    # ── Step 1: Vector Embedding similarity check ───
    goal_vec  = model.encode(goal)
    title_vec = model.encode(video_title)
    similarity = cosine_similarity(goal_vec, title_vec)

    print(f"Goal: {goal}")
    print(f"Video: {video_title}")
    print(f"Similarity Score: {similarity:.2f}")

    # ── Step 2: Decision logic ──────────────────────
    # High similarity → clearly focused, skip Gemini
    if similarity >= 0.45:
        return jsonify({
            "focus_score": 95,
            "ai_message": "Great focus! This video matches your goal perfectly 🎯",
            "similarity": round(similarity, 2),
            "method": "vector"
        })

    # Very low similarity → clearly distracted, skip Gemini
    if similarity <= 0.10:
        focus_score = max(0, 100 - distracted_time)
        return jsonify({
            "focus_score": focus_score,
            "ai_message": f"You've been distracted for {distracted_time}s. Get back on track! 🐾",
            "similarity": round(similarity, 2),
            "method": "vector"
        })

    # Middle ground (0.10 - 0.45) → uncertain, ask Gemini
    if not api_key:
        # No API key — make decision based on similarity alone
        focus_score = max(0, int(similarity * 100))
        return jsonify({
            "focus_score": focus_score,
            "ai_message": "Staying close to your goal — keep it focused! 💪",
            "similarity": round(similarity, 2),
            "method": "vector_fallback"
        })

    # ── Step 3: Gemini for uncertain cases only ─────
    try:
        genai.configure(api_key=api_key)
        gemini = genai.GenerativeModel('gemini-2.0-flash')

        prompt = f"""
        A student's learning goal: "{goal}"
        They are currently watching: "{video_title}"
        Semantic similarity score: {similarity:.2f} (scale 0-1)

        Is this video genuinely related to their learning goal?
        Reply in this exact JSON format only, nothing else:
        {{"related": true or false, "confidence": 0-100, "message": "one short encouraging or warning sentence"}}
        """

        response = gemini.generate_content(prompt)
        text = response.text.strip()

        # Clean JSON response
        text = text.replace("```json", "").replace("```", "").strip()
        result = json.loads(text)

        focus_score = result["confidence"] if result["related"] else max(0, 100 - distracted_time)

        return jsonify({
            "focus_score": focus_score,
            "ai_message": result["message"],
            "similarity": round(similarity, 2),
            "method": "gemini"
        })

    except Exception as e:
        # Gemini failed — fall back to vector result
        focus_score = max(0, int(similarity * 100))
        return jsonify({
            "focus_score": focus_score,
            "ai_message": "Keep focusing on your goal! 🎯",
            "similarity": round(similarity, 2),
            "method": "vector_fallback",
            "error": str(e)
        })


@app.route('/log', methods=['POST'])
def log_activity():
    data = request.json

    log_entry = {
        "mode": data.get("mode"),
        "video_title": data.get("video_title"),
        "is_shorts": data.get("is_shorts"),
        "timestamp": data.get("timestamp")
    }

    try:
        with open("fun_mode_logs.json", "r") as f:
            logs = json.load(f)
    except:
        logs = []

    logs.append(log_entry)

    with open("fun_mode_logs.json", "w") as f:
        json.dump(logs, f, indent=2)

    return jsonify({"status": "logged"})


if __name__ == '__main__':
    app.run(debug=True, port=5000)