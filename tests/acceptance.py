"""15 сценариев приёмки из ТЗ (раздел 13) + проверка переполнения экранов. Запуск: python3 tests/acceptance.py"""
import pathlib, sys, re
from playwright.sync_api import sync_playwright
URL = (pathlib.Path(__file__).parent.parent/'dist'/'index.html').as_uri()
res = []
def check(name, cond, info=''):
    res.append(bool(cond)); print(('PASS ' if cond else 'FAIL ') + name + (f'  [{info}]' if info and not cond else ''))
with sync_playwright() as p:
    b = p.chromium.launch()
    errors = []
    def page(w=390, h=844):
        c = b.new_context(viewport={'width': w, 'height': h}, timezone_id='Europe/Kyiv'); pg = c.new_page()
        pg.route(re.compile(r'https?://.*'), lambda r: r.abort())
        pg.on('pageerror', lambda e: errors.append(str(e.stack)[:600])); pg.on('console', lambda m: m.type == 'error' and 'ERR_FAILED' not in m.text and errors.append(m.text))
        pg.goto(URL); pg.wait_for_selector('#main h1', state='attached'); return pg
    def go(pg, h): pg.evaluate(f"location.hash='{h}'"); pg.wait_for_timeout(250)
    def text(pg): return pg.inner_text('#main')
    PASS1, PASS2, PASS3 = 'синя-груша-літає-77', 'теплий-човен-співає-12', 'зелений-кіт-читає-45'
    def fill_reg(pg, mail='nina@test.ua', pw=PASS1, name='Ніна', remember=False, invite=''):
        f = '#dlg form[data-form=register] '
        pg.fill(f+'[name=name]', name); pg.fill(f+'[name=email]', mail); pg.fill(f+'[name=password]', pw); pg.fill(f+'[name=again]', pw)
        if invite: pg.click(f+'summary'); pg.fill(f+'[name=invite]', invite)
        pg.check(f+'[name=consent]')
        if remember: pg.check(f+'[name=remember]')
        pg.click(f+'button.primary')
    def code_ok(pg):
        pg.wait_for_selector('#rc-code', timeout=15000); code = pg.inner_text('#rc-code'); pg.check('#dlg form[data-form=codeSaved] input'); pg.click('#dlg form[data-form=codeSaved] button'); pg.wait_for_timeout(250); return code
    def sign_up(pg, **kw):
        pg.evaluate("registerDialog()"); fill_reg(pg, **kw); return code_ok(pg)
    def log_in(pg, mail='nina@test.ua', pw=PASS1, remember=False):
        pg.evaluate("loginDialog()"); f = '#dlg form[data-form=login] '; pg.fill(f+'[name=email]', mail); pg.fill(f+'[name=password]', pw)
        if remember: pg.check(f+'[name=remember]')
        pg.click(f+'button.primary')
        until(pg, "!document.querySelector('#dlg').open || !document.querySelector('#dlg .form-error').hidden")
        return 'ok' if not pg.evaluate("document.querySelector('#dlg').open") else pg.inner_text('#dlg .form-error')
    def until(pg, expr, ms=15000):  # wait_for_function тут заборонений політикою безпеки сторінки
        for _ in range(ms // 100):
            if pg.evaluate(expr): return
            pg.wait_for_timeout(100)
        raise AssertionError('timeout: ' + expr)
    def scen(pg, i): go(pg, 'demo'); pg.click(f'[data-act=scen][data-i="{i}"]'); pg.wait_for_timeout(700)

    pg = page()
    pg.click('.reel >> nth=0 >> .caption h2 a'); pg.wait_for_timeout(300)
    if pg.is_visible('#dlg .pick'): pg.click('#dlg .pick >> nth=0'); pg.wait_for_timeout(300)
    t = text(pg); ok = '₴' in t
    pg.click('#main a.btn:has-text("Відкрити ресторан")'); pg.wait_for_timeout(300)
    check('01 гость: ролик → цена, меню, маршрут', ok and 'Меню' in text(pg) and pg.locator('a:has-text("Маршрут")').first.get_attribute('href').startswith('https://www.google.com/maps'))

    pg = page(); pg.evaluate("$('.feed').scrollTop=$$('.reel')[2].offsetTop"); pg.wait_for_timeout(900)
    vid = pg.evaluate('UI.feedAt'); top = pg.evaluate("$('.feed').scrollTop")
    pg.click(f'.reel[data-vid="{vid}"] .caption h2 a'); pg.wait_for_timeout(300)
    if pg.is_visible('#dlg .pick'): pg.click('#dlg .pick >> nth=0'); pg.wait_for_timeout(300)
    pg.click('.back'); pg.wait_for_timeout(600)
    check('02 возврат в тот же ролик', pg.evaluate('UI.feedAt') == vid and abs(pg.evaluate("$('.feed').scrollTop") - top) < 3, f"{vid} {pg.evaluate('UI.feedAt')} {top}")

    pg = page(); scen(pg, 2); marks = []
    marks.append('арахіс' in text(pg).lower())
    go(pg, 'restaurants-r8'); marks.append('сліди арахісу' in text(pg))
    go(pg, 'saved'); marks.append('сліди арахісу' in text(pg))
    go(pg, 'videos-v1'); marks.append('арахіс' in text(pg).lower())
    go(pg, 'feed'); marks.append('арахіс' in pg.inner_text('.reel[data-vid=v1]').lower())
    pg.evaluate("prefs().chatId=null;ask('десерт або випічка')"); go(pg, 'assistant'); marks.append('арахіс' in text(pg).lower() and 'Без арахісу' in text(pg))
    check('03 арахис виден в ленте, меню, карточке, сохранённом, чате', all(marks), str(marks))

    pg = page(); go(pg, 'dishes-d20'); check('04 пустой состав', 'Немає підтверджених даних' in text(pg))

    pg = page(); scen(pg, 4)
    before = pg.evaluate("alStatus(dish('d1'),'egg','v1').s")
    pg.fill('.editor textarea[name=ing]', 'курка, локшина, новий соус'); pg.click('.editor button.primary'); pg.wait_for_timeout(300)
    after = pg.evaluate("alStatus(dish('d1'),'egg','v1').s"); go(pg, 'dishes-d1')
    check('05 смена рецепта сбрасывает статус', before == 'contains' and after == 'unknown' and 'не підтверджені' in text(pg), f'{before} {after}')

    pg = page(); scen(pg, 5); pg.wait_for_timeout(300)
    items = pg.evaluate("curChat().msgs.at(-1).items.map(i=>{const d=dish(i.id),v=variant(d,i.v);return [rest(d.r).district,v.price,alStatus(d,'peanut',v.id).s]})")
    check('06 чат: район, бюджет, аллерген', items and all(a == 'Поділ' and b_ <= 450 and c == 'absent' for a, b_, c in items) and pg.locator('.answer a[href^="#dishes-"]').count() == len(items), str(items))
    pg.select_option('.params select[data-k=max]', '350'); pg.wait_for_timeout(200)
    check('06b изменение фильтра сохраняет остальные', pg.evaluate("(p=>p.district==='Поділ'&&p.max===350&&p.exclude.includes('peanut'))(curChat().params)"))
    pg.evaluate("prefs().chatId=null;ask('Рамен до 450 ₴ поруч із центром')"); pg.wait_for_timeout(200)
    check('06c подсказка «поруч із центром» даёт результат', pg.evaluate("curChat().msgs.at(-1).items.length") > 0)

    pg = page(); scen(pg, 6); check('07 чат без результатов', 'Відповідних позицій немає' in text(pg) and 'район або бюджет' in text(pg))

    pg = page(); scen(pg, 7); pg.click('[data-act=submit]'); pg.wait_for_timeout(2000)
    st = pg.evaluate("DB.videos[0].status"); title = pg.evaluate("DB.videos[0].title")
    pg.evaluate('UI.flags={}'); pg.click('[data-act=resubmit]'); pg.wait_for_timeout(4500)
    check('08 обрыв загрузки: черновик и повтор', st == 'error' and title == 'Перевірка обриву' and pg.evaluate("DB.videos[0].status") == 'review', st + ' ' + pg.evaluate("DB.videos[0].status"))

    pg = page(); scen(pg, 8)
    pg.fill('#reason-v9', 'Не видно страви'); pg.click('[data-act=mod][data-id=v9][data-s=rejected]'); pg.wait_for_timeout(200)
    pg.evaluate("signIn('u1')"); go(pg, 'creator'); a = 'Не видно страви' in text(pg); go(pg, 'videos-v9')
    check('09 отклонение: причина у автора, нет в выдаче', a and 'недоступне' in text(pg) and pg.evaluate("!publicVideos().some(v=>v.id==='v9')"))

    pg = page(); scen(pg, 9)
    check('10 чужой филиал отклонён', pg.evaluate("rest('r3').name") != 'Злам' and 'відхилив' in pg.inner_text('#toast'))
    check('10b чужое блюдо отклонено', pg.evaluate("(()=>{try{API.saveDish('d10',{},'v1',{price:1},1);return false}catch(e){return true}})()"))

    pg = page(); scen(pg, 10); a = 'Де шукати поруч' in text(pg)
    pg.select_option('.area-form select', 'Поділ'); pg.click('.area-form .btn.primary'); pg.wait_for_timeout(300)
    n = pg.locator('.reel[data-vid]').count(); go(pg, 'search'); pg.click('details.more summary'); pg.select_option('select[data-k=district]', 'Поділ'); pg.wait_for_timeout(200)
    check('11 без геолокации: лента и поиск по району', a and n > 0 and 'Страви: 0' not in text(pg), f'{a} {n}')

    pg = page(); scen(pg, 11); t = text(pg)
    check('12 сравнение', all(x in t for x in ['Ціна за порцію', 'Ресторан і філія', 'Позначки про склад', 'Відео', 'Головні відмінності']) and pg.locator('.cmp-col').count() == 2)

    pg = page(); scen(pg, 12)
    pg.click('[data-act=vote][data-id=d1]'); pg.wait_for_timeout(150); t1 = pg.evaluate("Object.values(votesOf(getList('demolist')))")
    pg.click('[data-act=vote][data-id=d18]'); pg.wait_for_timeout(150); t2 = pg.evaluate("Object.values(votesOf(getList('demolist')))")
    check('13 смена голоса', len(t1) == 2 and len(t2) == 2 and 'd18' in t2 and 'd1' not in t2, f'{t1} {t2}')

    pg = page(); scen(pg, 13); pg.click('#main [data-act=reelMenu]'); pg.click('#dlg .chapters button:has-text("Порція")'); pg.wait_for_timeout(100)
    v = float(pg.get_attribute('#main .player','data-t')); check('14 глава «Порція»', 1.9 <= v <= 3.5, v)

    pg = page(); go(pg, 'videos-v1'); seen = []
    for _ in range(28):
        pg.keyboard.press('Tab'); seen.append(pg.evaluate("(e=>e.className+'|'+getComputedStyle(e).outlineStyle)(document.activeElement)"))
    pg.focus('.stage'); pg.wait_for_timeout(500); was = pg.evaluate("[...PLAYERS.values()][0].playing")  # після прокрутки до відео плеєр встигає оновити стан
    pg.keyboard.press('Enter'); pg.wait_for_timeout(100)
    check('15 клавиатура: фокус виден, видео управляется', pg.evaluate("[...PLAYERS.values()][0].playing") != was and any(s.startswith('stage') and 'none' not in s for s in seen) and any('side-btn' in s for s in seen), str([was, pg.evaluate("[...PLAYERS.values()][0].playing"), pg.url[-20:], seen]))

    # дополнительные пути
    pg = page(); pg.click('.reel >> nth=0 >> [data-act=save]'); pg.click('#dlg [data-act=toRegister]'); fill_reg(pg); code_ok(pg); pg.wait_for_timeout(200)
    check('16 гость сохраняет после входа', pg.evaluate("Object.keys(prefs().saved.video).length") == 1)
    pg.evaluate("UI.flags.saveFail=true"); go(pg, 'dishes-d1'); pg.click('#main .btn.bm'); pg.wait_for_timeout(900)
    check('17 сбой закладки откатывается', not pg.evaluate("isSaved('dish','d1')") and 'Повторити' in pg.inner_text('#toast'))
    check('18 часы: ночная смена и часовой пояс', pg.evaluate("openState(rest('r5'),new Date('2026-11-27T21:30:00Z')).open && !openState(rest('r5'),new Date('2026-11-27T23:00:00Z')).open && openState(rest('r9')).text==='Години не вказані'"))
    pg = page(); pg.evaluate("signIn('s1');UI.branch='r1';UI.editDish='d1'"); go(pg, 'business'); pg.click('[data-act=parallel]'); pg.fill('.editor input[name=price]', '1'); pg.click('.editor button.primary'); pg.wait_for_timeout(200)
    check('19 конфликт версий', pg.evaluate("price(dish('d1'))") == 400 and pg.input_value('.editor input[name=price]') == '400')
    check('20 чужой XSS не исполняется', pg.evaluate("(()=>{dish('d1').name='<img src=x onerror=window.X=1>';render();return !window.X})()"))

    # ───── друга редакція ─────
    ui = lambda pg, sel: pg.get_attribute(sel, 'aria-pressed')
    pg = page(); pg.evaluate("signIn('u1');render()")
    btn = '.reel[data-vid=v1] .like'; n0 = int(pg.inner_text(btn + ' .count')); pg.click(btn); pg.wait_for_timeout(100)
    go(pg, 'videos-v1'); check('R1 лайк у стрічці видно на сторінці ролика', ui(pg, '#main .like') == 'true' and int(pg.inner_text('#main .like .count')) == n0 + 1)
    pg.evaluate("setLiked('v1',true);setLiked('v1',true)"); pg.wait_for_timeout(100); check('R1b повтор запиту не додає другий лайк', pg.evaluate("likeCount(video('v1'))") == n0 + 1)
    pg.click('#main .like'); pg.wait_for_timeout(100); go(pg, 'feed')
    check('R2 скасування лайка оновлює стрічку', ui(pg, btn) == 'false' and int(pg.inner_text(btn + ' .count')) == n0)
    pg.evaluate("UI.flags.saveFail=true"); pg.click(btn); pg.wait_for_timeout(900)
    check('R2b збій лайка відновлює стан і пропонує повтор', ui(pg, btn) == 'false' and 'Повторити' in pg.inner_text('#toast') and not pg.evaluate("isLiked('v1')"))
    pg.evaluate("UI.flags={}"); pg.click('#toast button'); pg.wait_for_timeout(100); check('R2c повтор спрацьовує', pg.evaluate("isLiked('v1')"))
    check('R2d лайк і закладка незалежні', not pg.evaluate("isSaved('video','v1')"))
    pg = page(); pg.evaluate("signIn('u1');render()"); go(pg, 'videos-v1'); pg.click('#main .side .bm'); pg.wait_for_timeout(80); go(pg, 'videos-v11'); pg.click('#main .side .bm'); pg.wait_for_timeout(80)
    pg.evaluate("UI.tab.saved='video'"); go(pg, 'saved'); check('R3 два ролики одного закладу — дві закладки', pg.locator('.video-card').count() == 2)
    pg.click('.video-card .bm[data-id=v1]'); pg.wait_for_timeout(100); a_ = pg.locator('.video-card').count(); go(pg, 'feed')
    check('R4 прибрана у збереженому закладка зникає й у стрічці', a_ == 1 and ui(pg, '.reel[data-vid=v1] .bm') == 'false' and ui(pg, '.reel[data-vid=v11] .bm') == 'true')
    pg = page(); go(pg, 'search'); pg.fill('#q', 'розріз чизкейка'); pg.wait_for_timeout(100)
    link = pg.locator('.moment a.btn:has-text("Дивитися розріз · 0:18")'); ok = link.count() == 1
    if ok: link.click(); pg.wait_for_timeout(250)
    t_ = float(pg.get_attribute('#main .player','data-t')) if ok else -1
    check('R5 «Дивитися розріз · 0:18» відкриває ролик з 0:18', ok and 'videos-v6-18' in pg.url and 18 <= t_ < 19.5, f'{ok} {t_}')
    go(pg, 'search'); pg.fill('#q', 'порція рамену'); pg.wait_for_timeout(100); check('R5b «порція рамену»: два ролики з главою', pg.locator('.moment a.btn.primary:has-text("Дивитися порцію")').count() == 2)
    pg.fill('#q', 'розріз піци'); pg.wait_for_timeout(100); check('R5c є відео без глави — звичайна картка', pg.locator('.moment a.btn:has-text("Дивитися відео")').count() >= 1)
    pg.fill('#q', 'розріз тірамісу борщу'); pg.wait_for_timeout(100); check('R5d немає відео — пропозиція змінити запит', 'Відео з таким моментом немає' in text(pg) and 'Результати за стравою' in text(pg))
    pg = page(); pg.evaluate("UI.feedTab='foryou';render()"); pg.evaluate("$('.feed').scrollTop=$$('.reel')[3].offsetTop"); pg.wait_for_timeout(900); vid = pg.evaluate('UI.feedAt')
    pg.click(f'.reel[data-vid="{vid}"] .like'); pg.click('#dlg [data-act=toRegister]'); fill_reg(pg); code_ok(pg); pg.wait_for_timeout(700)
    check('R6 гість після входу на тому ж ролику, дія виконана', pg.evaluate('UI.feedAt') == vid and pg.evaluate(f"isLiked('{vid}')") and abs(pg.evaluate(f"$('.reel[data-vid={vid}]').offsetTop-$('.feed').scrollTop")) < 3, vid)
    pg.evaluate("signIn('u1');render()"); go(pg, 'creator'); check('R7 автор бачить лайки кожної публікації', pg.locator('.likes-total').count() == pg.locator('.pub').count() > 0)
    pg = page(); pg.evaluate("signIn('u1');render()"); go(pg, 'videos-v1'); m0 = pg.inner_text('.moods .chip >> nth=0 >> b'); pg.click('.moods .chip >> nth=0'); pg.wait_for_timeout(100); m1 = pg.inner_text('.moods .chip >> nth=0 >> b'); pg.click('.moods .chip >> nth=0'); pg.wait_for_timeout(100)
    check('R8 враження додається й відкликається', int(m1) == int(m0) + 1 and pg.inner_text('.moods .chip >> nth=0 >> b') == m0)
    pg = page(); pg.evaluate("signIn('u1');UI.feedTab='subs';render()"); a_ = 'Тут поки порожньо' in text(pg)
    go(pg, 'authors-a2'); pg.click('.sub'); pg.wait_for_timeout(100); go(pg, 'restaurants-r8'); pg.click('.sub'); pg.wait_for_timeout(100); go(pg, 'feed')
    ids = pg.evaluate("$$('.reel[data-vid]').map(e=>e.dataset.vid)"); dates = pg.evaluate("$$('.reel[data-vid]').map(e=>video(e.dataset.vid).date)")
    go(pg, 'subs'); pg.click('[data-act=sub] >> nth=0'); pg.wait_for_timeout(100)
    check('R9 підписки: порожньо, нові спочатку, відписка', a_ and 'v6' in ids and 'v3' in ids and 'v1' not in ids and dates == sorted(dates, reverse=True) and pg.locator('.rows li').count() == 1, f'{a_} {ids}')
    pg = page(); pg.evaluate("signIn('u1');render()"); go(pg, 'dishes-d5'); pg.click('.wait button'); pg.wait_for_timeout(100)
    sv = pg.evaluate("isSaved('dish','d5')")
    pg.evaluate("signIn('s1');UI.branch='r1';UI.tab.biz='menu';render()"); go(pg, 'business')
    for st in ['ok', 'out', 'ok']: pg.select_option('select[data-ch=avail][data-id=d5]', st); pg.wait_for_timeout(100)
    pg.evaluate("signIn('u1');render()"); go(pg, 'notifications')
    check('R10 рівно одне сповіщення з посиланням', not sv and pg.locator('.rows a[href="#dishes-d5"]').count() == 1 and pg.evaluate("inbox().length") == 1)
    go(pg, 'dishes-d5'); pg.evaluate("dish('d5').state='out';render()"); pg.click('.wait button'); pg.wait_for_timeout(80); pg.click('.wait button'); pg.wait_for_timeout(80)
    pg.evaluate("signIn('s1');API.saveDish('d5',{state:'ok'},'v1',{},dish('d5').ver);signIn('u1')"); check('R11 скасоване сповіщення не надходить', pg.evaluate("inbox().length") == 1)
    pg = page(); pg.evaluate("""(()=>{const o=seedData();o.videos=o.videos.filter(v=>!['v11','v12'].includes(v.id));delete o.rev2;o.dishes[0].name='Моя зміна';localStorage.setItem(KEY,JSON.stringify(o))})()"""); pg.reload(); pg.wait_for_selector('#main h1', state='attached')
    check('R12 дані попередньої версії зберігаються й доповнюються', pg.evaluate("dish('d1').name==='Моя зміна'&&!!video('v11')&&video('v1').baseLikes>0"))
    for i in range(15, 22):
        scen(pg, i)
    check('R13 нові сценарії на екрані перевірки відкриваються', 'Екран не відкрився' not in text(pg))

    pg = page(); go(pg, 'search'); pg.fill('#q', 'густий бульйон'); pg.wait_for_timeout(150)
    card = pg.locator('.moment').first; ok = pg.locator('.moment').count() == 1 and card.locator('mark').count() >= 2 and 'Нічого не знайдено' not in text(pg)
    if ok: card.locator('a.btn').click(); pg.wait_for_timeout(250)
    check('S1 фраза із субтитрів відкриває ролик', ok and 'videos-v1-0' in pg.url)
    go(pg, 'search'); pg.fill('#q', 'багато тахіні'); pg.wait_for_timeout(150); link = pg.locator('.moment a.btn:has-text("Дивитися з 0:08")'); ok = link.count() == 1
    if ok: link.click(); pg.wait_for_timeout(250)
    t_ = float(pg.get_attribute('#main .player','data-t')) if ok else -1; check('S2 субтитр відкривається з потрібної секунди', ok and 8 <= t_ < 9.5, t_)
    go(pg, 'search'); pg.fill('#q', 'абракадабра'); pg.wait_for_timeout(150); check('S3 немає збігів — звичайний порожній стан', pg.locator('.moment').count() == 0 and 'Нічого не знайдено' in text(pg))
    pg.fill('#q', 'тахіні'); pg.evaluate("F().district='Поділ';render(true)"); pg.wait_for_timeout(150); check('S4 фільтри діють на субтитри', pg.locator('.moment').count() == 0)
    pg = page(); go(pg, 'restaurants-r1'); pg.click('[role=tab]:has-text("Відео:")'); pg.wait_for_timeout(100); t = text(pg)
    ids = pg.evaluate("(a=>[a.tagged.map(v=>v.id).sort(),a.mentioned.map(m=>m.v.id)])(aboutRest(rest('r1')))")
    check('S5 позначки та згадки чужих роликів', ids == [['v1','v11','v12'], ['v13']] and 'Позначили заклад: 3' in t and 'Згадують без позначки: 1' in t, ids)
    pg.click('.about-item a:has-text("Дивитися з 0:00")'); pg.wait_for_timeout(200); check('S6 згадка відкриває ролик', 'videos-v13-0' in pg.url)
    go(pg, 'restaurants-r3'); pg.click('[role=tab]:has-text("Відео:")'); pg.wait_for_timeout(100)
    sec = pg.locator('.rest-body section').first
    check('S7 власні відео окремо від чужих', sec.locator('a[href="#videos-v2"]').count() > 0 and sec.locator('a[href="#videos-v13"]').count() == 0)

    pg = page(); pg.wait_for_timeout(500); first = '.reel >> nth=0 >> '
    check('T1 немає смуги керування, звуку й великої кнопки', pg.locator('.controls, .seek, [data-act=sound], .reel .chapters, .caption .btn').count() == 0)
    state = lambda: pg.evaluate("[...PLAYERS.values()][0].playing")
    a_ = state(); pg.click(first + '.stage', position={'x': 120, 'y': 250}); b1 = state(); pg.click(first + '.stage', position={'x': 120, 'y': 250}); c1 = state()
    check('T2 натискання на відео ставить паузу й відновлює', a_ and not b1 and c1, f'{a_} {b1} {c1}')
    s0 = pg.inner_text(first + '.subs').strip(); pg.click(first + '[data-act=reelMenu]'); pg.click('#dlg [data-act=subs]'); pg.click('#dlg [data-act=close] >> nth=0'); pg.wait_for_timeout(200); s1 = pg.inner_text(first + '.subs').strip()
    bg = pg.evaluate("getComputedStyle($('.reel .subs')).backgroundColor"); above = pg.evaluate("$('.reel .subs').getBoundingClientRect().bottom<=$('.reel h2').getBoundingClientRect().top")
    check('T3 субтитри вмикаються в «…», без фону, над назвою', s0 == '' and s1 != '' and bg == 'rgba(0, 0, 0, 0)' and above, f'{s0!r} {s1!r} {bg} {above}')
    sizes = pg.evaluate("(()=>{const r=$('.reel'),c=$('.caption',r);return [$('.stage',r).clientHeight/innerHeight,c.querySelector('h2').getBoundingClientRect().top-r.getBoundingClientRect().top,r.clientHeight]})()")
    check('T4 відео займає екран, підпис унизу', sizes[0] > .88 and sizes[1] / sizes[2] > .75, sizes)
    pg.click(first + '.to-rest'); pg.wait_for_timeout(300); t = text(pg)
    check('T5 іконка відкриває ресторан із переглянутим відео', 'restaurants-r1-v1' in pg.url and 'Ви дивилися це відео' in t and 'Страви з ролика' in t and pg.locator('.watched a[href="#videos-v1"]').count() > 0)
    go(pg, 'restaurants-r1'); check('T6 без переходу з відео блоку немає', 'Ви дивилися' not in text(pg))
    go(pg, 'videos-v1'); pg.focus('.stage'); pg.keyboard.press('Enter'); a_ = float(pg.get_attribute('#main .player', 'data-t')); pg.keyboard.press('ArrowRight'); b1 = float(pg.get_attribute('#main .player', 'data-t'))
    check('T7 стрілки перемотують із клавіатури', 4 < b1 - a_ < 6 or b1 > 17, f'{a_} {b1}')

    pg = page(); pg.wait_for_timeout(400); pg.click('.reel >> nth=0 >> .similar-btn'); pg.click('#dlg button.primary'); a_ = 'Виберіть хоча б' in pg.inner_text('#dlg')
    pg.select_option('#dlg select[name=dish]', 'd3'); pg.click('#dlg .pick-chip:has-text("Хрустка скоринка")'); pg.click('#dlg .pick-chip:has-text("До 350")'); pg.click('#dlg button.primary'); pg.wait_for_timeout(500)
    got = pg.evaluate("$$('.reel[data-vid]').map(e=>{const v=video(e.dataset.vid);return v.dishes.map(dish).some(d=>UI.similar.ids.includes(d.id)&&price(d)<=350&&traitsOf(d).includes('crisp'))||v.dishes.some(i=>UI.similar.ids.includes(i))})")
    ok = pg.evaluate("UI.similar.ids.every(i=>price(dish(i))<=350&&traitsOf(dish(i)).includes('crisp'))")
    check('N1 «Хочу щось схоже»: стрічка схожих у бюджеті', a_ and ok and len(got) >= 3 and all(got) and 'Схожі:' in text(pg), f'{a_} {ok} {got}')
    pg.click('[data-act=endSimilar] >> nth=0'); pg.wait_for_timeout(300); check('N2 вихід повертає до того самого відео', pg.evaluate("UI.feedTab==='foryou'&&UI.feedAt==='v1'"))
    pg.click('.reel[data-vid=v1] .close-ups button:has-text("У розрізі")'); pg.wait_for_timeout(100); v = float(pg.get_attribute('.reel[data-vid=v1] .player', 'data-t')); check('N3 мітка «У розрізі» переходить до кадру', 8 <= v < 9.5, v)
    pg = page(); scen(pg, 23); pg.click('[data-act=suggestMoments]'); pg.wait_for_timeout(300); n = pg.locator('.sg-item').count(); before = pg.evaluate("video('demomoments').chapters.length")
    pg.fill('.sg-item >> nth=0 >> input', '3'); pg.press('.sg-item >> nth=0 >> input', 'Tab'); pg.wait_for_timeout(100); pg.click('.sg-item >> nth=0 >> [data-act=sgAccept]'); pg.wait_for_timeout(200); pg.click('.sg-item >> nth=0 >> [data-act=sgReject]'); pg.wait_for_timeout(200)
    st = pg.evaluate("(v=>[v.chapters.map(c=>c.t),v.aiLog.map(x=>x.decision),v.suggest.source])(video('demomoments'))")
    check('N4 пропозиції таймкодів чекають рішення автора', n == 3 and before == 0 and st[0] == [3] and st[1] == ['edited', 'rejected'] and 'без ШІ' in st[2] and 'Журнал перевірки: 2' in text(pg), f'{n} {before} {st}')
    pg = page(); pg.click('.reel >> nth=0 >> .caption a[href^="#restaurants-"]'); pg.wait_for_timeout(300); heads = pg.locator('.course h2').all_inner_texts()
    tile = pg.inner_text('.tile:has-text("Рамен із куркою")')
    check('N5 меню ресторану у відео за категоріями', heads == ['Закуски', 'Основні', 'Десерти'] and 'Рамен із куркою' in tile and '390' in tile and 'Відео ще немає' in text(pg), f'{heads} {tile}')
    pg = page(); pg.evaluate("signIn('u1');createList(['d1'])"); pg.wait_for_timeout(300); pg.fill('input[data-ch=listTitle]', 'Вечеря в суботу'); pg.press('input[data-ch=listTitle]', 'Tab'); pg.wait_for_timeout(150)
    pg.select_option('select[data-ch=listAdd]', 'd10'); pg.wait_for_timeout(150); pg.click('.watch >> nth=0'); pg.wait_for_timeout(300); played = pg.locator('.vote-video .player').count()
    pg.click('[data-act=vote][data-id=d10]'); pg.wait_for_timeout(150)
    check('N6 добірка: назва, страви, відео, лідер', played == 1 and 'Вечеря в суботу' in text(pg) and 'Найбільше голосів' in pg.inner_text('.vote-card >> nth=1'), played)

    pg = page(320, 640); pg.wait_for_timeout(600)
    h = pg.evaluate("(()=>{const r=$('.reel'),b=$$('.close-ups button',r).map(x=>x.getBoundingClientRect().top);const side=$('.side',r).getBoundingClientRect(),head=$('.feed-head').getBoundingClientRect();return [new Set(b).size,$('.close-ups',r).offsetHeight,!!$('.side .similar-btn',r),!!$('.caption .similar-btn',r),side.top>=head.bottom]})()")
    check('M1 мітки одним рядком, «схоже» в правій колонці', h[0] == 1 and h[1] <= 30 and h[2] and not h[3] and h[4], h)
    go(pg, 'restaurants-r1'); names = pg.locator('.rest-tabs [role=tab]').all_inner_texts(); pg.click('[data-act=menuView][data-id=list]'); a_ = pg.locator('.rest-body .tile').count() == 0 and 'Гьодза' in text(pg)
    pg.click('[data-act=menuView][data-id=video]'); check('M2 три вкладки, меню відео або списком', len(names) == 3 and a_ and pg.locator('.rest-body .tile').count() > 0, names)

    # українська мова чату та інтерфейсу
    pg = page()
    q = lambda t: pg.evaluate('t=>parseLocal(t)', t)
    a = q('Знайди десерт на Подолі без горіхів до 200 грн і покажи відео')
    b_ = q('Куди піти удвох на вечерю?'); c = q('піцу без молока біля метро в центрі, зараз відчинено')
    d = q('щось без грибів'); e = q('вʼєтнамський суп поруч із Печерськом'); f = q('можна з яйцем, рамен на Позняках')
    check('21 розбір українських запитів', a.get('dish')=='Десерти' and a.get('district')=='Поділ' and a.get('max')==200 and a.get('exclude')==['nuts'] and a.get('video')
        and b_.get('perTwo') and 'вечеря' in b_.get('occasion','') and c.get('dish')=='піца' and c.get('exclude')==['milk'] and c.get('openNow') and c.get('district')=='Центр'
        and 'exclude' not in d and e.get('cuisine')=='В’єтнамська' and e.get('nearby') and f.get('allow')==['egg'], str([a,b_,c,d,e,f]))
    for h in ['Знайди десерт і покажи відео','Куди піти удвох на вечерю?']:
        pg.evaluate('t=>{prefs().chatId=null;ask(t)}', h); pg.wait_for_timeout(150)
        check('22 підказка дає результат: '+h, pg.evaluate("curChat().msgs.at(-1).items?.length") > 0)
    go(pg,'search'); pg.fill('#q','піцу'); a1 = pg.evaluate("DB.dishes.filter(d=>dishMatches(d,F())).length"); pg.fill('#q',"вєтнамська"); a2 = pg.evaluate("DB.dishes.filter(d=>dishMatches(d,F())).length")
    check('23 пошук українською', a1 > 0 and a2 > 0, f'{a1} {a2}')
    # жодних російських літер на екранах
    pg = page(1440,900); pg.evaluate("signIn('m1');prefs().allergens=ALLERGENS.map(a=>a.id);prefs().saved.dish={d1:2,d26:1};UI.compare=['d1','d26'];DB.videos.find(v=>v.id==='v10').author='m1'")
    ru = []
    for s_ in ['feed','search','videos-v1','dishes-d1','dishes-d20','dishes-d37','restaurants-r1','restaurants-r9','assistant','saved','compare','collections-c1','authors-a2','subs','notifications','videos-v12','profile','allergens','creator','creator-v10','business','admin','demo','privacy']:
        go(pg, s_)
        tabs = pg.evaluate("[''].concat(route.name==='business'?['card','allergens','videos','stats','team']:route.name==='admin'?['complaints','claims','collections','audit']:route.name==='restaurants'?['about','videos']:[])")
        for tb in tabs:
            if tb: pg.evaluate(f"UI.tab[route.name==='business'?'biz':route.name==='admin'?'admin':'r-'+route.param]='{tb}';render()")
            html = pg.evaluate("document.body.innerText+' '+$$('[aria-label],[placeholder]').map(e=>(e.getAttribute('aria-label')||'')+' '+(e.placeholder||'')).join(' ')+' '+$$('option,textarea,input').map(e=>e.textContent+' '+(e.value||'')).join(' ')")
            ru += [(s_,tb,m) for m in re.findall(r'[^\n]{0,25}[ыэъёЫЭЪЁ][^\n]{0,25}', html)]
    check('24 на екранах немає російського тексту', not ru, str(ru[:12]))
    # макеты: нет горизонтальной прокрутки
    screens = ['feed','restaurants-r1','search','videos-v1','videos-v12','authors-a2','subs','notifications','dishes-d5','dishes-d1','restaurants-r1','assistant','saved','compare','lists-demolist','collections-c1','profile','allergens','creator','creator-v10','business','admin','demo','privacy']
    shots = pathlib.Path('/tmp/shots'); shots.mkdir(exist_ok=True)
    for w, h in [(320, 700), (390, 844), (768, 1000), (1440, 900)]:
        bad = []
        pg = page(w, h)
        pg.evaluate("signIn('m1');prefs().saved.dish={d1:2,d26:1};UI.compare=['d1','d26'];DB.lists.demolist={id:'demolist',owner:'m1',title:'Що беремо?',ids:['d1','d10','d18'],pinned:''};prefs().allergens=['peanut','egg'];DB.videos.find(v=>v.id==='v10').author='m1';ask('рамен на Подолі')")
        pg.evaluate("subsOf().author={a2:1};DB.users.m1.waits={d5:1};DB.users.m1.inbox=[{id:'n1',dish:'d1',at:'2026-11-27',read:false}]")
        for s in screens:
            go(pg, s)
            tabs = pg.evaluate("[''].concat(route.name==='business'?['card','allergens','videos','stats','team']:route.name==='admin'?['complaints','claims','collections','audit']:[])")
            for tb in tabs:
                if tb: pg.evaluate(f"UI.tab[route.name==='business'?'biz':'admin']='{tb}';render()")
                over = pg.evaluate("document.documentElement.scrollWidth-innerWidth")
                if over > 0: bad.append((s, tb, over))
                if w in (390, 1440) or (w == 320 and s in ('feed','dishes-d1')):
                    pg.screenshot(path=str(shots/f'{w}-{s}{"-"+tb if tb else ""}.png'))
        check(f'ширина {w}: без горизонтальной прокрутки', not bad, str(bad))
    # демонстрація для конкурсу: запит за ознакою → страва → розріз
    pg = page()
    pg.evaluate("ask('Хочу щось хрустке до 350 грн')"); go(pg, 'assistant'); pg.wait_for_timeout(300)
    got = pg.evaluate("curChat(false).msgs.at(-1).items.map(i=>[i.id,traitsOf(dish(i.id)).includes('crisp'),price(dish(i.id))])")
    check('D1 чат: хрустке до 350 грн', bool(got) and all(c and pr <= 350 for _, c, pr in got) and 'd3' in [g[0] for g in got], str(got))
    pg.click('.answer:has-text("Гьодза") a.btn:has-text("Відео")'); pg.wait_for_timeout(400)
    pg.click('#main .close-ups button:has-text("У розрізі")'); pg.wait_for_timeout(400)
    cur = pg.inner_text('#main .close-ups [aria-current=true]')
    check('D2 зі страви в чаті до моменту «У розрізі»', 'videos-v1' in pg.url and 'розрізі' in cur, pg.url + ' ' + cur)
    pg.evaluate("prefs().chatId=null;ask('Хочу щось хрустке до 350 грн без молока')"); pg.wait_for_timeout(300)
    r = pg.evaluate("(m=>[m.items.map(i=>i.id),m.unknown])(curChat(false).msgs.at(-1))")
    check('D3 без молока: страви без даних не потрапляють', r == [['d3', 'd22', 'd23'], 2] or (sorted(r[0]) == ['d22', 'd23', 'd3'] and r[1] == 2), str(r))
    # пара на двох, одна страва без м’яса
    pg = page()
    def last(q, new=True):
        pg.evaluate("([q,n])=>{if(n)prefs().chatId=null;ask(q)}", [q, new]); pg.wait_for_timeout(300)
        return pg.evaluate("(m=>({p:m.params,pairs:(m.pairs||[]).map(x=>({r:x.r,sum:x.sum,ids:x.dishes.map(d=>d.id),veg:x.dishes.filter(d=>isVeg(dish(d.id))).length})),items:(m.items||[]).length,none:!m.pairs}))(curChat(false).msgs.at(-1))")
    q = 'Вечеря на двох на Подолі, спільний бюджет 800 грн, одна страва має бути без м’яса'
    a = last(q)
    check('E1 це умова пари, а не вегетаріанська кухня', a['p']['oneVeg'] and not a['p']['cuisine'] and a['p']['district'] == 'Поділ' and a['p']['max'] == 800, str(a['p']))
    ok = bool(a['pairs']) and all(x['veg'] >= 1 and x['sum'] <= 800 and len(set(x['ids'])) == 2 for x in a['pairs']) and any(sorted(x['ids']) == ['d1', 'd2'] and x['sum'] == 750 for x in a['pairs'])
    check('E2 пари з одного закладу, зокрема з мішаним меню', ok and pg.evaluate("curChat(false).msgs.at(-1).pairs.every(x=>x.dishes.every(d=>dish(d.id).r===x.r&&rest(x.r).district==='Поділ'))"), str(a['pairs']))
    go(pg, 'assistant'); t_ = text(pg); pg.screenshot(path='/tmp/pair.png', full_page=True)
    check('E3 чат показує обидві страви й підсумок', 'Рамен із куркою' in t_ and 'Місо-рамен із тофу' in t_ and '750 ₴' in t_ and 'двоих' not in pg.inner_html('#main'), t_[:300])
    b_ = last('до 300 грн', False)
    check('E4 пари немає — чат так і каже', b_['p']['oneVeg'] and b_['pairs'] == [] and 'Пари за заданими умовами немає' in text(pg), str(b_))
    pg.click('.msg.bot >> nth=-1 >> [data-k=oneVeg]'); pg.wait_for_timeout(300)
    c_ = pg.evaluate("(m=>[m.params.oneVeg,!!m.pairs])(curChat(false).msgs.at(-1))")
    check('E5 умову можна прибрати', c_ == [False, False], str(c_))
    d_ = last('Вегетаріанський ресторан на Печерську')
    e_ = last('Холодна закуска без м’яса')
    check('E6 звичайні запити без пари не змінилися', d_['none'] and d_['p']['cuisine'] == 'Вегетаріанська' and e_['none'] and not e_['p']['oneVeg'], str([d_['p'], e_['p']]))
    f_ = [pg.evaluate("q=>!!parseLocal(q).oneVeg&&!parseLocal(q).cuisine", s_) for s_ in ['Одна з двох страв без м’яса', 'Один із нас вегетаріанець', 'Нам на двох, одному без м’яса', 'Одно блюдо без мяса']]
    check('E7 різні формулювання', all(f_), str(f_))
    # перевірка перед публікацією: заперечення, числа, назви страв, зламана адреса
    pg = page()
    def pl(q): return pg.evaluate("q=>parseLocal(q)", q)
    a, b_, c_, d_ = pl('бюджет 1 000 грн на двох'), pl('дешевше 200'), pl('не японська кухня'), pl('не хочу гостре')
    check('Q1 суми та заперечення', a.get('max') == 1000 and b_.get('max') == 200 and not c_.get('cuisine') and c_['notes'] and d_.get('noSpicy') and not d_.get('trait'), str([a, b_, c_, d_]))
    def chat_res(q):
        pg.evaluate("q=>{prefs().chatId=null;ask(q)}", q); pg.wait_for_timeout(200)
        return pg.evaluate("(m=>({ids:(m.items||[]).map(i=>i.id),veg:(m.items||[]).every(i=>isVeg(dish(i.id))),hot:(m.items||[]).some(i=>traitsOf(dish(i.id)).includes('spicy'))}))(curChat(false).msgs.at(-1))")
    r1, r2, r3 = chat_res('без м’яса на Подолі'), chat_res('Щось не гостре до 300 грн'), chat_res('тірамісу')
    check('Q2 без м’яса, не гостре, назва страви', r1['veg'] and 'd2' in r1['ids'] and r2['ids'] and not r2['hot'] and r3['ids'] == ['d13'], str([r1, r2, r3]))
    chat_res('рамен без курки'); go(pg, 'assistant')
    check('Q3 чат каже про невраховану умову', 'не враховано' in text(pg), text(pg)[:200])
    check('Q4 інше місто й локшина', pl('Хочу рамен у Харкові').get('city') == 'Харків' and pl('рамен у Херсоні').get('otherCity') and pl('локшина').get('dish') == 'Локшина' and not pl('рамен на Борщагівці').get('otherCity') and pl('рамен на Борщагівці').get('dish') == 'рамен', str(pl('рамен на Борщагівці')))
    pg.goto(URL + '#%'); pg.reload(); pg.wait_for_timeout(800)
    check('Q5 зламана адреса не ламає сайт', 'Сторінка недоступна' in pg.inner_text('#main'), pg.inner_text('body')[:200])
    # ───── акаунти з паролем ─────
    def stored(pg): return pg.evaluate("JSON.stringify(Object.assign({},localStorage))+JSON.stringify(Object.assign({},sessionStorage))")
    c = b.new_context(viewport={'width': 390, 'height': 844}, timezone_id='Europe/Kyiv')
    c.route(re.compile(r'https?://.*'), lambda r: r.abort())
    def tab():
        t = c.new_page(); t.on('pageerror', lambda e: errors.append(str(e.stack)[:600])); t.on('console', lambda m: m.type == 'error' and 'ERR_FAILED' not in m.text and errors.append(m.text))
        t.goto(URL); t.wait_for_selector('#main h1', state='attached'); return t
    pg = tab(); pg.evaluate("loginDialog()")
    check('A1 вхід вимагає пароль, пошта не підставлена', pg.locator('#dlg input[type=password][required]').count() == 1 and pg.input_value('#dlg [name=email]') == '' and pg.get_attribute('#dlg [name=password]', 'autocomplete') == 'current-password')
    pg.evaluate("registerDialog()"); bad = []
    for pw in ['short', 'password123456', 'aaaaaaaaaaaaaa', 'nina2026-nina2026']:
        pg.evaluate("document.querySelector('#dlg [name=password]').removeAttribute('minlength')"); fill_reg(pg, pw=pw); pg.wait_for_timeout(150); bad.append(pg.is_visible('#dlg .form-error'))
    pg.fill('#dlg [name=password]', PASS1); pg.fill('#dlg [name=again]', PASS2); pg.click('#dlg form button.primary'); pg.wait_for_timeout(150)
    check('A2 слабкі та різні паролі відхиляються', all(bad) and 'не збігаються' in pg.inner_text('#dlg .form-error') and pg.evaluate("Object.keys(Store.read().users).length") == 0, str(bad))
    code = sign_up(pg); uid_ = pg.evaluate('me()')
    pg.evaluate("prefs().allergens=['sesame'];prefs().searches=['таємний-запит'];DB.accounts[me()].phone='+380500000000';const v=newDraft(me(),'r1');v.title='Таємна чернетка';ask('секретна фраза чату про рамен');save()")
    pg.wait_for_timeout(500)
    secrets = [PASS1, code, code.replace('-', ''), 'nina@test.ua', 'таємний-запит', '+380500000000', 'Таємна чернетка', 'секретна фраза']
    leak = [x for x in secrets if x in stored(pg)]
    check('A3 пароль і особисті дані не лежать у сховищі відкритим текстом', not leak and len(code.replace('-', '')) == 24, str(leak))
    pg.evaluate("ACT.logout()"); pg.wait_for_timeout(400); go(pg, 'profile')
    gone = pg.evaluate("id=>[me(),!!DB.users[id],DB.accounts[id].email,DB.videos.some(v=>v.title==='Таємна чернетка'),signIn(id),me()]", uid_)
    check('A4 після виходу дані зняті з пам’яті, без пароля не зайти', gone == [None, False, '', False, False, None] and 'nina@test.ua' not in pg.content() and not [x for x in secrets if x in stored(pg)], str(gone))
    wrong = log_in(pg, pw=PASS2); unknown = log_in(pg, mail='nobody@test.ua')
    check('A5 однакова відповідь на чужий пароль і невідому пошту', wrong == unknown == 'Неправильна пошта або пароль.' and pg.evaluate('me()') is None, f'{wrong} / {unknown}')
    r = log_in(pg)
    back = pg.evaluate("[prefs().allergens,prefs().searches[0],DB.accounts[me()].phone,DB.videos.some(v=>v.title==='Таємна чернетка')]")
    check('A6 правильний пароль повертає дані', r == 'ok' and back[0] == ['sesame'] and back[2] == '+380500000000' and back[3], f'{r} {back}')
    pg.reload(); pg.wait_for_selector('#main h1', state='attached'); pg.wait_for_timeout(600)
    check('A7 без «Запам’ятати» після оновлення пароль потрібен знову', pg.evaluate('me()') is None and not [x for x in secrets if x in stored(pg)])
    log_in(pg, remember=True); pg.reload(); pg.wait_for_selector('#main h1', state='attached'); until(pg, 'me()!==null')
    check('A8 «Запам’ятати мене» відновлює вхід і дані', pg.evaluate("prefs().allergens") == ['sesame'] and pg.evaluate("Keep.get().then(k=>[k.key.extractable,Object.keys(k).sort().join()])") == [False, 'epoch,id,key,until'])
    two = tab(); until(two, 'me()!==null'); pg.evaluate("ACT.logout()"); two.wait_for_timeout(700)
    check('A9 вихід закриває акаунт в іншій вкладці', two.evaluate('me()') is None and two.evaluate("id=>!DB.users[id]", uid_)); two.close()
    pg.reload(); pg.wait_for_selector('#main h1', state='attached'); pg.wait_for_timeout(500); check('A10 після виходу запам’ятаний вхід видалено', pg.evaluate('me()') is None and pg.evaluate('Keep.get()') is None)
    log_in(pg, remember=True); pg.evaluate("Auth.session.until=Date.now()-1;Auth.tick()"); a_ = pg.evaluate('me()') is None
    log_in(pg); pg.evaluate("Auth.activeAt=Date.now()-16*60e3;Auth.tick()")
    check('A11 вихід після бездіяльності та після строку', a_ and pg.evaluate('me()') is None)
    log_in(pg); go(pg, 'profile'); pg.click('[data-act=secPass]'); pg.fill('#dlg [name=current]', PASS3); pg.fill('#dlg [name=password]', PASS2); pg.fill('#dlg [name=again]', PASS2); pg.click('#dlg button.primary'); pg.wait_for_selector('#dlg .form-error:not([hidden])', timeout=15000)
    pg.fill('#dlg [name=current]', PASS1); pg.click('#dlg button.primary'); until(pg, "!document.querySelector('#dlg').open")
    left = pg.evaluate("document.querySelector('#dlg').innerHTML"); pg.evaluate("ACT.logout()")
    old = log_in(pg, pw=PASS1); new = log_in(pg, pw=PASS2)
    check('A12 зміна пароля: потрібен старий, після зміни він не діє', old != 'ok' and new == 'ok' and PASS2 not in left and pg.evaluate("prefs().allergens") == ['sesame'], f'{old} {new}')
    pg.evaluate("ACT.logout();recoverDialog()"); f = '#dlg form[data-form=recover] '
    pg.fill(f+'[name=email]', 'nina@test.ua'); pg.fill(f+'[name=code]', 'AAAA-AAAA-AAAA-AAAA-AAAA-AAAA'); pg.fill(f+'[name=password]', PASS3); pg.fill(f+'[name=again]', PASS3); pg.click(f+'button.primary'); pg.wait_for_selector('#dlg .form-error:not([hidden])', timeout=15000)
    a_ = pg.evaluate('me()') is None; pg.fill(f+'[name=code]', code.lower().replace('-', ' ')); pg.click(f+'button.primary'); code2 = code_ok(pg)
    pg.evaluate("ACT.logout()"); old = log_in(pg, pw=PASS2); new = log_in(pg, pw=PASS3)
    oldcode = pg.evaluate("c=>Auth.recover({email:'nina@test.ua',code:c,password:'ще-один-довгий-пароль-9'}).then(()=>'ok',e=>e.message)", code)
    check('A13 відновлення кодом; старий код і пароль не діють', a_ and code2 != code and old != 'ok' and new == 'ok' and oldcode != 'ok' and pg.evaluate("prefs().allergens") == ['sesame'], f'{old} {new} {oldcode}')
    pg.evaluate("ACT.logout();Store.update(s=>s.tries={})")
    msgs = [log_in(pg, pw='неправильний-пароль-1') for _ in range(5)]; blocked = log_in(pg, pw=PASS3)
    pg.reload(); pg.wait_for_selector('#main h1', state='attached'); still = log_in(pg, pw=PASS3)
    check('A14 після п’яти помилок пауза, вона переживає оновлення', 'Забагато спроб' in blocked and 'Забагато спроб' in still, f'{msgs[-1]} / {blocked}')
    pg.evaluate("Store.update(s=>s.tries={})"); raw = pg.evaluate("id=>localStorage.getItem(VAULT(id))", uid_)
    pg.evaluate("id=>{const v=JSON.parse(localStorage.getItem(VAULT(id)));v.data=(v.data[0]==='A'?'B':'A')+v.data.slice(1);localStorage.setItem(VAULT(id),JSON.stringify(v))}", uid_)
    r = log_in(pg, pw=PASS3); check('A15 підмінені дані не відкриваються', 'пошкоджені' in r and pg.evaluate('me()') is None, r)
    pg.evaluate("([id,v])=>localStorage.setItem(VAULT(id),v)", [uid_, raw]); log_in(pg, pw=PASS3)
    pg.evaluate("ACT.reset()"); pg.click('#cf-yes'); pg.wait_for_timeout(400); r = log_in(pg, pw=PASS3)
    check('A16 скидання даних не видаляє акаунт і не відкриває його', r == 'ok' and pg.evaluate("prefs().allergens") == ['sesame'])
    pg.evaluate("signIn('m1')"); pg.wait_for_timeout(300)
    check('A17 тестова роль не бачить даних акаунта', pg.evaluate("id=>!DB.users[id]&&DB.accounts[id].email===''&&Auth.session===null", uid_) and not [x for x in secrets if x in stored(pg)])
    sign_up(pg, mail='second@test.ua', pw=PASS2, name='Друга')
    check('A18 другий акаунт не бачить даних першого', pg.evaluate("id=>!DB.users[id]&&prefs().allergens.length===0&&prefs().searches.length===0", uid_))
    dup = pg.evaluate("p=>Auth.register({name:'Х',email:'NINA@test.ua',password:p}).then(()=>'ok',e=>e.message)", PASS1)
    check('A19 повторна реєстрація тієї ж пошти відхиляється', 'уже є' in dup or 'вже є' in dup, dup)
    go(pg, 'profile'); pg.click('[data-act=deleteAcc]'); me2 = pg.evaluate('me()'); pg.fill('#dlg [name=current]', 'неправильний-пароль-1'); pg.click('#dlg button.primary'); pg.wait_for_selector('#dlg .form-error:not([hidden])', timeout=15000); a_ = pg.evaluate('me()') == me2
    pg.fill('#dlg [name=current]', PASS2); pg.click('#dlg button.primary'); pg.wait_for_timeout(2000)
    check('A20 видалення лише з паролем, без залишків', a_ and pg.evaluate("id=>!Store.read().users[id]&&!localStorage.getItem(VAULT(id))&&!DB.accounts[id]&&!DB.users[id]&&me()===null", me2))
    # запрошення працівника
    pg.evaluate("signIn('o1');API.invite('staff@test.ua',['r1'])"); inv = pg.evaluate("DB.invites.at(-1).code"); pg.evaluate("signIn(null)")
    r1_ = pg.evaluate("p=>Auth.register({name:'Чужий',email:'staff@test.ua',password:p,invite:'WRONGCOD'}).then(()=>!!member())", PASS1)
    pg.evaluate("p=>Auth.remove(p)", PASS1); pg.wait_for_timeout(200); pg.evaluate("signIn(null)")
    r2_ = pg.evaluate("([p,c])=>Auth.register({name:'Працівник',email:'staff@test.ua',password:p,invite:c}).then(()=>!!member())", [PASS1, inv])
    check('A21 доступ працівника лише з кодом запрошення', r1_ is False and r2_ is True, f'{r1_} {r2_}')
    c.pages and [t.close() for t in c.pages[1:]]
    pg.evaluate("signIn(null)"); log_in(pg, mail='staff@test.ua', pw=PASS1, remember=True); two = tab(); until(two, 'me()!==null')
    pg.evaluate("([a,b])=>Auth.changePassword(a,b)", [PASS1, PASS2]); two.wait_for_timeout(1200)
    st = [pg.evaluate('me()!==null'), two.evaluate('me()===null'), pg.evaluate('Keep.get().then(k=>!!k&&k.epoch===Auth.session.epoch)')]
    check('A24 зміна пароля закриває інші вкладки, але не поточну', all(st), str(st))
    pg.evaluate("ACT.logout()"); log_in(pg, mail='staff@test.ua', pw=PASS2); two.wait_for_timeout(300); log_in(two, mail='staff@test.ua', pw=PASS2)
    two.evaluate("Auth.activeAt=Date.now()-16*60e3;Auth.tick()"); pg.wait_for_timeout(700)
    check('A25 бездіяльність однієї вкладки не закриває іншу', two.evaluate('me()===null') and pg.evaluate('me()!==null')); two.close()
    csp = pg.get_attribute('meta[http-equiv=Content-Security-Policy]', 'content')
    pg.evaluate("document.body.insertAdjacentHTML('beforeend','<img src=x onerror=window.Z=1>')"); pg.wait_for_timeout(300)
    errors[:] = [e for e in errors if 'Content Security Policy' not in e and 'net::ERR' not in e]
    check('A22 політика безпеки блокує сторонні скрипти', "script-src 'sha256-" in csp and pg.evaluate('!window.Z'))
    pg = page(320, 640); pg.evaluate("registerDialog()"); a_ = pg.evaluate("(d=>d.scrollWidth-d.clientWidth)(document.querySelector('#dlg'))"); sign_up(pg); go(pg, 'profile'); b_ = pg.evaluate("document.documentElement.scrollWidth-innerWidth"); pg.screenshot(path='/tmp/shots/auth-profile.png', full_page=True)
    pg.evaluate("ACT.logout();loginDialog()"); pg.screenshot(path='/tmp/shots/auth-login.png'); pg.evaluate("registerDialog()"); pg.screenshot(path='/tmp/shots/auth-register.png'); pg.evaluate("codeDialog(randomCode(24))"); pg.screenshot(path='/tmp/shots/auth-code.png')
    check('A23 форми вміщаються на вузькому екрані', a_ <= 0 and b_ <= 0, f'{a_} {b_}')
    # ───── міста ─────
    pg = page()
    info = pg.evaluate("CITY_NAMES.map(c=>{prefs().city=c;const r=restsIn(c),d=DB.dishes.filter(x=>inCity(x.r,c)),v=publicVideos().filter(x=>inCity(x.r,c));return [c,r.length,d.length,v.length,feedList().length,liveCollections().length,r.every(x=>Object.hasOwn(districtsOf(c),x.district)),DB.dishes.filter(x=>dishMatches(x,emptyFilters())).every(x=>inCity(x.r,c))]})")
    check('C1 понад 20 міст, у кожному заклади, відео, стрічка й добірки', len(info) >= 21 and all(r >= 2 and d >= 8 and v >= 4 and f == v and k >= 1 and a and b_ for _, r, d, v, f, k, a, b_ in info), str([i for i in info if i[1] < 2 or i[3] < 4 or not i[6]]))
    ids = pg.evaluate("[DB.restaurants,DB.dishes,DB.videos,DB.collections].map(a=>a.length-new Set(a.map(x=>x.id)).size)")
    check('C2 ідентифікатори не повторюються', ids == [0, 0, 0, 0], ids)
    pg = page(); pg.click('.feed-head .city'); pg.select_option('#dlg [data-ch=city]', 'Львів'); pg.wait_for_timeout(300); a_ = 'Сихів' in pg.inner_text('#dlg .area-form'); pg.click('#dlg [data-act=close] >> nth=0'); pg.wait_for_timeout(200)
    ok = pg.evaluate("$$('.reel[data-vid]').length>0&&$$('.reel[data-vid]').every(e=>rest(video(e.dataset.vid).r).city==='Львів')")
    go(pg, 'search'); pg.select_option('main [data-ch=city]', 'Одеса'); pg.wait_for_timeout(200)
    od = pg.evaluate("""$$('#res a[href^="#dishes-"]').every(a=>rest(dish(a.getAttribute('href').slice(8)).r).city==='Одеса')"""); pg.select_option('main [data-ch=city]', 'Львів'); ok = ok and od; pg.reload(); pg.wait_for_selector('#main h1', state='attached')
    check('C3 вибір міста змінює стрічку й зберігається', a_ and ok and pg.evaluate("cityNow()") == 'Львів', f'{a_} {ok}')
    pg = page()
    bad = pg.evaluate("CITY_NAMES.filter(c=>{const forms={'Київ':'у Києві','Львів':'у Львові','Одеса':'в Одесі','Харків':'у Харкові','Дніпро':'у Дніпрі','Запоріжжя':'у Запоріжжі','Вінниця':'у Вінниці','Івано-Франківськ':'в Івано-Франківську','Чернівці':'у Чернівцях','Тернопіль':'у Тернополі','Луцьк':'у Луцьку','Рівне':'у Рівному','Ужгород':'в Ужгороді','Полтава':'у Полтаві','Черкаси':'у Черкасах','Чернігів':'у Чернігові','Житомир':'у Житомирі','Суми':'у Сумах','Хмельницький':'у Хмельницькому','Кропивницький':'у Кропивницькому','Миколаїв':'у Миколаєві'};return parseLocal('Хочу борщ '+forms[c]+' до 300 грн').city!==c})")
    check('C4 чат розпізнає кожне місто', not bad, bad)
    bad = [q for q in ['котлета по-київськи', 'вареники по-полтавськи', 'в межах суми 300 грн', 'рівно о сьомій борщ', 'піца на Подолі', 'суші в центрі'] if pg.evaluate("q=>parseLocal(q).city||''", q)]
    check('C5 звичайні слова не перемикають місто', not bad, bad)
    bad = pg.evaluate("CITY_NAMES.flatMap(c=>Object.keys(districtsOf(c)).filter(d=>parseLocal(d+' піца',c).district!==d).map(d=>c+': '+d))")
    check('C6 чат розпізнає райони кожного міста', not bad, bad)
    def msg(q, new=True):
        pg.evaluate("([q,n])=>{if(n)prefs().chatId=null;ask(q)}", [q, new]); pg.wait_for_timeout(300)
        return pg.evaluate("(m=>({p:m.params||null,t:m.text||'',cities:(m.items||[]).map(i=>rest(dish(i.id).r).city),pairs:(m.pairs||[]).map(x=>rest(x.r).city)}))(curChat(false).msgs.at(-1))")
    a = msg('Борщ у Львові до 300 грн'); b2 = msg('а в Одесі?', False); c_ = msg('Вечеря на двох у Харкові, бюджет 900 грн, одна страва без м’яса'); d_ = msg('борщ у Херсоні'); e_ = msg('борщ на Сихові у Львові'); f_ = msg('а в Дніпрі', False)
    check('C7 чат шукає в названому місті', a['cities'] and set(a['cities']) == {'Львів'} and b2['cities'] and set(b2['cities']) == {'Одеса'} and b2['p']['max'] == 300 and c_['pairs'] and set(c_['pairs']) == {'Харків'} and 'немає' in d_['t'] and f_['p']['district'] == '' and set(f_['cities']) == {'Дніпро'}, str([a, b2, c_['pairs'], d_['t'][:50], e_, f_]))
    msg('Піца в Тернополі'); pg.evaluate("ACT.toSearch({dataset:{i:curChat(false).msgs.length-1}})"); pg.wait_for_timeout(300)
    check('C8 перехід у пошук перемикає місто', pg.evaluate("cityNow()") == 'Тернопіль' and 'Піца' in text(pg))
    pg.evaluate("setCity('Київ');save()"); go(pg, 'dishes-c1r1d1'); check('C9 пряме посилання на страву іншого міста відкривається', pg.evaluate("rest(dish('c1r1d1').r).city") == 'Львів' and 'недоступн' not in text(pg).lower())
    sim = pg.evaluate("similarDishes('c1r1d1',['broth'],0).concat(similarDishes('c2r1d1',[],400)).map(i=>rest(dish(i).r).city)")
    check('C10 схожі страви — з того самого міста', len(sim) > 0 and set(sim) <= {'Львів', 'Одеса'}, set(sim))
    pg = page(); pg.evaluate(r"(()=>{const o=seedData();for(const k of ['restaurants','dishes','videos','collections'])o[k]=o[k].filter(x=>!/^c\d+[rk]/.test(x.id));delete o.rev5;o.dishes[0].name='Моя зміна';localStorage.setItem(KEY,JSON.stringify(o))})()"); pg.reload(); pg.wait_for_selector('#main h1', state='attached')
    check('C11 збережені дані доповнюються містами без втрати змін', pg.evaluate("dish('d1').name==='Моя зміна'&&restsIn('Львів').length>=2"))
    src = pathlib.Path(__file__).parent.parent/'ai-proxy'/'tasks.js'
    server = {m.group(1): re.findall(r"'(.+?)'(?=, |$)", m.group(2)) for m in re.finditer(r"^  '(.+?)': \[(.*)\],?$", src.read_text(), re.M)}
    check('C12 міста на сервері збігаються з сайтом', server == pg.evaluate("Object.fromEntries(CITY_NAMES.map(c=>[c,Object.keys(districtsOf(c))]))"), list(server.items())[:3])
    for w in (320, 1440):
        pg = page(w, 800); bad = []
        pg.evaluate("prefs().city='Івано-Франківськ';signIn('m1');UI.branch='c1r1';render()")
        for sc in ['feed', 'search', 'restaurants-c6r1', 'assistant', 'business', 'admin', 'creator-v10', 'profile']:
            if sc == 'assistant': pg.evaluate("ask('вареники в Івано-Франківську')"); pg.wait_for_timeout(200)
            go(pg, sc)
            if sc == 'admin': pg.evaluate("UI.tab.admin='collections';render()")
            o = pg.evaluate("document.documentElement.scrollWidth-innerWidth")
            if o > 0: bad.append((sc, o))
            pg.screenshot(path=f'/tmp/shots/city-{w}-{sc}.png')
        check(f'C13 ширина {w}: міста не ламають екрани', not bad, bad)
    # ───── кнопка «Назад» ─────
    pg = page()
    def step(sel): pg.locator(sel).first.click(); pg.wait_for_timeout(300); return pg.evaluate('location.hash')
    bk = '#main [data-act=back]'
    step('#nav a[href="#search"]'); d = step('#res a[href^="#dishes-"]'); b1 = step(bk)
    check('B1 зі страви назад у пошук', b1 == '#search', b1)
    step('#res a[href^="#dishes-"]'); r = step('#main a[href^="#restaurants-"]'); b2 = step(bk); b3 = step(bk)
    check('B2 ланцюжок пошук → страва → ресторан повертається по кроках', b2 == d and b3 == '#search', f'{r} {b2} {b3}')
    pg.evaluate("scrollTo(0,600)"); pg.wait_for_timeout(100); y = pg.evaluate('scrollY')
    pg.evaluate("location.hash='restaurants-r1'"); pg.wait_for_timeout(300); pg.evaluate("scrollTo(0,500)"); y2 = pg.evaluate('scrollY'); pg.evaluate("location.hash='dishes-d1'"); pg.wait_for_timeout(300); step(bk)
    check('B3 назад повертає й місце прокрутки', y2 > 0 and abs(pg.evaluate('scrollY') - y2) < 3, f"{y2} {pg.evaluate('scrollY')}")
    step(bk); check('B4 прокрутка пошуку збережена', y > 0 and abs(pg.evaluate('scrollY') - y) < 3, f"{y} {pg.evaluate('scrollY')}")
    pg.evaluate("location.hash='dishes-d2'"); pg.wait_for_timeout(300); pg.reload(); pg.wait_for_selector(bk); b5 = step(bk)
    check('B5 після перезавантаження назад веде на попередню сторінку', b5 == '#search', b5)
    pg.evaluate("history.forward()"); pg.wait_for_timeout(300); b6 = step(bk); check('B6 кнопки браузера не збивають порядок', b6 == '#search', b6)
    # ───── PWA: встановлення та робота без інтернету ─────
    import http.server, threading, functools
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(pathlib.Path(__file__).parent.parent)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    home = f'http://127.0.0.1:{srv.server_address[1]}/index.html'
    c = b.new_context(viewport={'width': 390, 'height': 844}, timezone_id='Europe/Kyiv'); pg = c.new_page(); seen = []
    pg.route(re.compile(r'https://.*'), lambda r: r.abort()); pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.on('console', lambda m: m.type == 'error' and 'ERR_' not in m.text and seen.append(m.text))
    pg.goto(home); pg.wait_for_selector('#main h1', state='attached')
    man = pg.evaluate("fetch(document.querySelector('link[rel=manifest]').href).then(r=>r.json())")
    check('P1 маніфест застосунку', man['display'] == 'standalone' and len(man['icons']) >= 2, man)
    pg.evaluate("navigator.serviceWorker.ready.then(()=>true)"); pg.reload(); pg.wait_for_selector('#main h1', state='attached')
    check('P2 service worker керує сторінкою', pg.evaluate("!!navigator.serviceWorker.controller"))
    cdp = c.new_cdp_session(pg); errs = cdp.send('Page.getInstallabilityErrors')['installabilityErrors']
    check('P3 браузер вважає сайт придатним до встановлення', not [e for e in errs if e['errorId'] != 'in-incognito'], errs)
    check('P4 без порушень політики безпеки', not seen, seen[:3])
    srv.shutdown(); srv.server_close(); c.set_offline(True)
    pg.goto(home.replace('index.html', '')); pg.wait_for_selector('#main h1', state='attached', timeout=8000)
    go(pg, 'search'); check('P5 сайт відкривається без інтернету', 'Пошук' in text(pg) and pg.locator('#res a').count() > 0)
    c.close()
    check('нет ошибок JavaScript', not errors, str(errors[:5]))
    b.close()
print(f'\n{sum(res)}/{len(res)}'); sys.exit(0 if all(res) else 1)
