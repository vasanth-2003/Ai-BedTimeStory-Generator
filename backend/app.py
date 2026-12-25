import os,requests,json,base64
from flask import Flask,request,Response
from flask_cors import CORS
from dotenv import load_dotenv
from langchain.chat_models import init_chat_model
from langgraph.checkpoint.memory import InMemorySaver
from langchain.agents import create_agent

checkpointer = InMemorySaver()
load_dotenv()
app = Flask(__name__)
CORS(app, expose_headers=["X-Story-Text"])

gemini_api_key = os.getenv("GEMINI_API_KEY")
murf_api_key = os.getenv("MURFAI_API_KEY")

story_prompt = '''You are Luna, a gentle bedtime storyteller. Create a SHORT story (under 300 words) for {child_name}, age {age}. Include their favorite things: {interests}. Theme: {lesson}.

Rules:
1. Use simple words appropriate for a {age}-year-old
2. Keep a gentle, soothing tone throughout
3. The story MUST have a happy ending
4. Make {child_name} the hero of the story
5. Use sensory details - soft sounds, warm colors, gentle breezes
6. End with the character falling asleep peacefully
7. Include a subtle lesson about {lesson} woven naturally into the story
8. Do NOT use scary elements, loud noises, or conflict that might upset a child
9. Keep it under 300 words - this is a bedtime story, not a novel

Be warm, magical, and comforting. This story should make a child feel safe and sleepy.'''

continue_story_prompt =  '''Continue the bedtime story with a "Part 2" chapter. Keep the SAME characters, setting, and tone from the original story.

Rules:
1. Start with "And the next night..." or a similar gentle transition
2. Build on what happened in the first story
3. Keep the same gentle, soothing tone
4. Under 300 words
5. End with {child_name} falling asleep peacefully again
6. Include another subtle lesson about {lesson}
7. Reference specific characters and details from the original story

Keep it warm and magical!'''

model = init_chat_model(
    "google_genai:gemini-3.5-flash-lite",
    api_key = gemini_api_key
)
config = {"configurable":{"thread_id":"session_id"}}
agent = create_agent(
    model=model,
    tools = [],
    checkpointer=checkpointer
)

def text_speech(agent_msg):

    BASE_URL = "https://global.api.murf.ai/v1/speech/stream"
    payload = {
        "text": agent_msg,
        "voiceId": "en-US-natalie",
        "model": "FALCON",
        "locale":"en-IN",
        "sampleRate": 24000,
        "format": "MP3",
    }
    
    headers = {
        "Content-Type": "application/json",
        "api-key": murf_api_key
    }
    response = requests.post(
        BASE_URL,
        headers=headers,
        data=json.dumps(payload),
        stream=True
    )
    if response.status_code != 200:
        print("Murf error:", response.status_code, response.text)
        return None

    def generate():
        # Raw MP3 bytes (no base64) so the browser can append them directly
        for chunk in response.iter_content(chunk_size=4096):
            if chunk:
                yield chunk
    return generate()


def audio_response(agent_msg):
    audio = text_speech(agent_msg)
    if audio is None:
        return {"error": "Text-to-speech failed"}, 502
    resp = Response(audio, mimetype="audio/mpeg")
    # Header values must be ASCII, so send the story as base64 of UTF-8
    resp.headers["X-Story-Text"] = base64.b64encode(agent_msg.encode("utf-8")).decode("ascii")
    return resp


@app.route("/health",methods=["GET"])
def testing():
    return {
        "message":"server running sucessfully"
}

child_name=None
age = None
interests = None
lesson = None


@app.route("/start-story",methods=["POST"])
def start_story():
    global child_name, age, interests, lesson
    data = request.json
    child_name, age, interests, lesson = (
    data["child_name"],
    data["age"],
    data["interests"],
    data["lesson"]
    )
    prompt = story_prompt.format(child_name=child_name,age=age,interests=interests,lesson=lesson)
    agent_response = agent.invoke({"messages":[{"role":"user","content":prompt}]},config=config)
    agent_msg = agent_response["messages"][-1].text
    return audio_response(agent_msg)

@app.route('/continue-story',methods=["POST"])
def continue_story():
    prompt = continue_story_prompt.format(lesson=lesson,child_name=child_name)
    agent_response = agent.invoke({"messages":[{"role":"user","content":prompt}]},config=config)
    agent_msg = agent_response["messages"][-1].text
    return audio_response(agent_msg)



if (__name__=="__main__"):
    app.run(host = "127.0.0.1", port=5000,debug = True)