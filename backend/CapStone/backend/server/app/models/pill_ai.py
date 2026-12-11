# server/app/models/pill_ai.py

import os
import json
from PIL import Image

from ..core.config import GEMINI_MODEL


def analyze_pill_image_llm(image_path: str) -> dict:
    """
    image_path: 서버에 저장된 알약 이미지 경로

    return 예시:
    {
      "pill_name": "...",
      "appearance": "...",
      "main_usage": "...",
      "warning": "...",
      "extra_advice": "..."
    }
    실패 시: {"error": "...", "raw": "..."} 형태로 리턴
    """
    api_key = os.getenv("GOOGLE_API_KEY")
    if not api_key:
        return {"error": "no_api_key"}

    # 무거운 의존성이라 실제 사용할 때만 로드.
    # (예전 google-generativeai 패키지는 지원 종료 → 공식 후속 패키지 google-genai 사용)
    from google import genai
    from google.genai import types

    # 60초 안에 답이 없으면 포기 (사용자가 로딩 화면에 갇히지 않게)
    client = genai.Client(api_key=api_key, http_options=types.HttpOptions(timeout=60_000))

    # 이미지 열기
    img = Image.open(image_path).convert("RGB")

    system_prompt = """
당신은 노년층을 위한 약사 보조 AI입니다.
이미지를 보고 알약의 글자, 색, 모양 등을 분석한 뒤,
아래 JSON 형식으로만 한국어로 출력하세요.

반드시 이 형식을 지키세요:

{
  "pill_name": "알약 이름(모르면 'unknown')",
  "appearance": "색, 모양, 각인 등 외형 설명",
  "main_usage": "이 약의 주요 용도 또는 추정 사용 목적 (모르면 'unknown')",
  "warning": "주의해야 할 점 또는 일반적인 복용 주의사항 (모르면 'unknown')",
  "extra_advice": "노년층에게 도움이 될 추가 조언 한 문장 (예: 복약 전 의사와 상담 권장 등)"
}

다른 문장은 절대 출력하지 말고, 반드시 위 JSON 형식만 출력하세요.
모르는 정보는 'unknown' 이라고 작성하세요.
"""

    try:
        # 모델은 GEMINI_MODEL 환경변수로 교체 가능
        response = client.models.generate_content(
            model=GEMINI_MODEL,
            contents=[system_prompt, img],
            config=types.GenerateContentConfig(response_mime_type="application/json"),
        )
        text = (response.text or "").strip()
    except Exception as e:  # 네트워크/쿼터/안전필터 등
        return {"error": f"llm_call_failed: {type(e).__name__}"}

    # ```json ... ``` 같은 거 제거
    cleaned = (
        text.replace("```json", "")
            .replace("```", "")
            .strip()
    )

    try:
        data = json.loads(cleaned)
    except Exception:
        return {"error": "json_parse_failed"}
    if not isinstance(data, dict):
        return {"error": "json_parse_failed"}
    return data
