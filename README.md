# Draw AI Studiod

2D 캐릭터, 사진, 포즈 참고 이미지를 이용해 실사화, 피규어화, 포즈 합성, 3D 렌더 느낌, 턴어라운드, 3D 제작용 컨셉시트를 만드는 로컬 웹앱입니다. 기본 백엔드는 무료 로컬 생성용 ComfyUI입니다.

## 프로젝트 상태

이 저장소는 완성된 상용 서비스가 아니라, 무료 로컬 이미지 생성이 어디까지 가능한지 확인하기 위한 실험용 MVP입니다.

실험 결과, 단순한 `SDXL + img2img + toy LoRA` 구성만으로는 사람 사진을 안정적으로 고퀄리티 피규어로 변환하기 어렵다는 한계가 있었습니다. 특히 얼굴 특징 유지와 피규어 형태 변환을 동시에 만족하려면 추가 워크플로우가 필요합니다.

## 실행

```powershell
npm start
```

브라우저에서 `http://localhost:3000`을 열면 됩니다.

간단 실행:

- `start-comfy.bat`: ComfyUI 무료 로컬 생성 서버 실행
- `start-app.bat`: Draw AI Studio 웹앱 실행
- `start-all.bat`: 둘 다 새 창으로 실행

## 무료 로컬 이미지 생성 연결

이 앱은 기본적으로 `http://127.0.0.1:8188`에서 실행 중인 ComfyUI API에 붙습니다.

1. ComfyUI Portable 또는 ComfyUI Desktop을 설치합니다.
2. SDXL 계열 체크포인트 모델을 `ComfyUI/models/checkpoints`에 넣습니다.
3. ComfyUI를 NVIDIA GPU 모드로 실행합니다.
4. 이 앱에서 이미지를 업로드하고 `생성하기`를 누릅니다.

ComfyUI 주소가 다르면:

```powershell
$env:COMFY_URL="http://127.0.0.1:8188"
npm start
```

현재 기본 워크플로우는 ComfyUI 기본 노드만 사용합니다. ControlNet OpenPose, IP-Adapter, Detailer를 설치하면 포즈 유지와 캐릭터 보존을 더 강하게 확장할 수 있습니다.

## OpenAI API로 쓰고 싶을 때

OpenAI API 키를 환경변수로 설정하면 실제 이미지 생성/편집 요청을 보냅니다.

```powershell
$env:IMAGE_BACKEND="openai"
$env:OPENAI_API_KEY="sk-..."
npm start
```

기본 모델은 `gpt-image-2`입니다. 바꾸고 싶으면:

```powershell
$env:OPENAI_IMAGE_MODEL="gpt-image-1"
npm start
```

API 키가 없으면 앱은 결과 이미지를 만들지 않고, 각 모드에 맞는 생성 지시문과 워크플로우를 미리 보여줍니다.

## 모드

- 실사화: 2D 캐릭터나 사진을 현실적인 이미지로 변환
- 피규어: SD/캐릭터 비율을 유지한 PVC/레진 피규어 렌더
- 포즈 합성: 대상 이미지와 포즈 이미지를 조합
- 3D 렌더: 입체적인 게임/시네마틱 렌더 느낌
- 턴어라운드: 앞/옆/뒤 뷰 컨셉 이미지
- 3D 제작용: 실제 3D 모델링/API 연결을 위한 멀티뷰 컨셉시트

진짜 `.obj`, `.glb`, `.stl` 같은 3D 모델 파일 생성은 별도 image-to-3D API를 추가로 연결해야 합니다.

## 한계점

- 사람 사진을 넣고 피규어화할 때, 기본 img2img만으로는 얼굴 클로즈업 구도에 묶이거나 반대로 원본 인물성을 잃을 수 있습니다.
- 피규어 스타일 LoRA만으로는 원본 얼굴/옷/헤어 특징을 안정적으로 보존하기 어렵습니다.
- 포즈 합성은 ControlNet OpenPose가 붙어야 제대로 안정화됩니다.
- 캐릭터/얼굴 유지를 위해서는 IP-Adapter, FaceID, PhotoMaker 같은 참조 이미지 기반 노드가 필요합니다.
- 결과 품질은 모델, LoRA, 프롬프트, denoise 값, 업스케일/디테일러 구성에 크게 좌우됩니다.
- 현재 저장소에는 대용량 ComfyUI 런타임, Python 가상환경, 모델 파일을 포함하지 않습니다.

## 다음 개선 방향

- IP-Adapter 또는 FaceID 기반 참조 유지 추가
- ControlNet OpenPose를 이용한 포즈/실루엣 제어
- 피규어/3D 스타일에 특화된 모델 또는 더 좋은 LoRA 교체
- 얼굴/손 디테일러와 업스케일러 추가
- ComfyUI 워크플로우 JSON을 명시적으로 저장하고 앱에서 선택 가능하게 개선
