import asyncio
from playwright.async_api import async_playwright
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required']
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS, headless=True)
        for url in ['http://127.0.0.1:3100/']:
            pg = await (await b.new_context(viewport={'width': 1280, 'height': 720})).new_page()
            errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto(url); await pg.wait_for_timeout(2500)
            await pg.mouse.click(640, 360); await pg.wait_for_timeout(12000)
            r = await pg.evaluate("""async () => {
              const m = await import('./audio.js');
              m.initAudio();
              await new Promise(r => setTimeout(r, 15000));
              const keys = ['hey','curse','curse_soft','curse_rage','fart_small','fart_long','fart_big','burp','beatbox_short','beatbox_phrase','music_beatbox','hiccup','sneeze_pre','sneeze_small','sneeze_big','butt_wiggle','bulb_shake','clap','bulb_flash','kick_swing','kick_hit','kick_voice','vend_buy','can_open','drink','gun_shot','shot_hit','gun_shot_red','shot_hit_red','gun_shot_military','shot_hit_military','gun_shot_silver','shot_hit_silver','gun_shot_neon','shot_hit_neon','gun_shot_gold','shot_hit_gold','gun_shot_aqua','shot_hit_aqua','gun_shot_sakura','shot_hit_sakura','gun_shot_pink','shot_hit_pink','gun_shot_hanabi','shot_hit_hanabi','gun_shot_shadow','shot_hit_shadow','reload','caught','step_carpet','step_tile','amb_hum','ui_tick','ui_go','ui_select','ui_loading','music_dance','music_moonwalk','music_breakdance','music_title'];
              const has = Object.fromEntries(keys.map(k => [k, m.hasSample(k)]));
              m.play('hey'); m.play('gun', 0, 0, {g: 'neon'}); m.play('shotHit', 0, 0, {g: 'gold'}); m.play('gun', 0, 0, {g: 'nothing'}); m.play('beat', 0, 0, {small: true}); m.play('beat', 0.5, 0, {small: false}); m.play('beat', 10, 0, {small: false});
              return has;
            }""")
            print(url, r, 'errors', errs[:3])
        await b.close()
asyncio.run(main())
