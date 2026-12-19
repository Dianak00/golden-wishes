"""Generate original seasonal photo backgrounds locally with OpenVINO CPU."""
import argparse
import datetime as dt
import gc
import hashlib
import json
import os
import time
from pathlib import Path

MODEL_ID = "OpenVINO/stable-diffusion-v1-5-int8-ov"
PROMPTS = {
    "christmas": [
        "luxury photographic Christmas interior, tall decorated natural fir tree with gold glass ornaments, cozy fireplace, snow outside tall window, warm candlelight, wrapped champagne gold gifts",
        "elegant rustic chalet at Christmas, green fir with hundreds of tiny golden fairy lights, soft cream sofa, glowing lanterns, gift boxes, snow at window"
    ],
    "new-year": [
        "photoreal luxury new year still life, two elegant crystal flutes on dark marble, golden shimmering bubbles, dark unbranded bottle, brilliant golden fireworks through huge night window",
        "cinematic elegant new year night, gold sequined ribbon, crystal glasses and candle lanterns on black marble, warm golden fireworks above city skyline"
    ]
}
STYLE = ("professional luxury editorial photograph, realistic materials, beautiful warm gold lighting, "
         "full scene in lower two thirds, dark uncluttered top third for typography, vertical composition, no text, no letters, no logo")
NEGATIVE = "illustration, cartoon, vector art, low resolution, blurry, watermark, letters, text, logo, distorted, oversaturated"

def prepare(model):
    from huggingface_hub import snapshot_download
    model.mkdir(parents=True, exist_ok=True)
    marker=model/".gw-model-ready.json"
    if marker.is_file():
        check_model(model)
        print("Model already available:",model)
        return
    # Download public model only. No token, no API inference, no remote executable code.
    snapshot_download(repo_id=MODEL_ID,local_dir=str(model),max_workers=2,token=False)
    check_model(model)
    marker.write_text(json.dumps({"repository":MODEL_ID}),encoding="utf8")
    print("Model downloaded:",model)

def check_model(model):
    for p in ["model_index.json","unet/openvino_model.xml","unet/openvino_model.bin",
              "text_encoder/openvino_model.xml","vae_decoder/openvino_model.xml"]:
        if not (model/p).is_file() or (model/p).stat().st_size==0:
            raise RuntimeError("Missing model component: "+p)

def generate_background(model,backgrounds,theme,day,slot,steps):
    from PIL import Image
    if not (model/".gw-model-ready.json").is_file():
        raise RuntimeError("Model not prepared; run --prepare first.")
    check_model(model)
    seed = int.from_bytes(hashlib.sha256(f"{day}|{theme}|{slot}|sd15-v1".encode()).digest()[:4],"little")
    backgrounds.mkdir(parents=True,exist_ok=True)
    source=backgrounds/f"{day}-{theme}-{slot:02d}-{seed}.png"
    if source.exists():
        with Image.open(source) as im: im.verify()
        print("Using existing generated background:",source)
        return source
    import openvino_genai
    start=time.monotonic()
    print("Loading quantized model on CPU; this can take several minutes.",flush=True)
    pipe=openvino_genai.Text2ImagePipeline(str(model),"CPU")
    prompt=PROMPTS[theme][seed%len(PROMPTS[theme])]+", "+STYLE
    def callback(step,total,latent):
        print(f"AI step {step+1}/{total}",flush=True)
        return False
    result=pipe.generate(prompt,negative_prompt=NEGATIVE,width=512,height=768,
                         num_inference_steps=steps,num_images_per_prompt=1,
                         guidance_scale=7.5,rng_seed=seed,callback=callback)
    image=Image.fromarray(result.data[0]).convert("RGB")
    if image.size!=(512,768):
        raise RuntimeError(f"Unexpected AI image dimensions: {image.size}")
    tmp=source.with_suffix(".tmp.png")
    image.save(tmp)
    with Image.open(tmp) as im: im.verify()
    tmp.replace(source)
    del result,pipe
    gc.collect()
    print(f"Background generated in {(time.monotonic()-start)/60:.1f} minutes: {source}",flush=True)
    return source

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--prepare",action="store_true")
    parser.add_argument("--model",type=Path,default=Path("/models/sd15-int8"))
    parser.add_argument("--backgrounds",type=Path,default=Path("/backgrounds"))
    parser.add_argument("--out",type=Path,default=Path("/out"))
    parser.add_argument("--theme",choices=PROMPTS,default="christmas")
    parser.add_argument("--date",type=dt.date.fromisoformat,default=dt.date.today())
    parser.add_argument("--slot",type=int,choices=(1,2),default=1)
    parser.add_argument("--steps",type=int,choices=range(12,31),default=20)
    args=parser.parse_args()
    if args.prepare:
        prepare(args.model)
        return
    os.environ["HF_HUB_OFFLINE"]="1"
    source=generate_background(args.model,args.backgrounds,args.theme,args.date,args.slot,args.steps)
    from photo_render import render
    year = args.date.year + (args.date.month == 12)
    render(source,args.theme,year,args.out)

if __name__=="__main__": main()
