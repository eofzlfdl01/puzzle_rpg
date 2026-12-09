import { DEFAULT_CONFIG } from '../../core/config';
import { exportCode, importCode, newSave } from '../../core/save';
import { state } from '../../game/state';

/**
 * 세이브 내보내기 / 불러오기 창.
 * 글자 복사·붙여넣기는 게임 캔버스로는 불편해서 일반 HTML로 띄운다.
 */

const CSS = `
.so-dlg-back{position:fixed;inset:0;background:rgba(0,0,0,.8);display:flex;align-items:center;justify-content:center;z-index:50;
  padding:max(16px,env(safe-area-inset-top)) 16px max(16px,env(safe-area-inset-bottom));box-sizing:border-box;touch-action:auto}
.so-dlg{background:#0f0b15;border:2px solid #6a5a88;border-radius:12px;width:100%;max-width:520px;padding:18px;color:#e6ddf2;
  font:16px "Apple SD Gothic Neo","Malgun Gothic",sans-serif;box-sizing:border-box;-webkit-user-select:text;user-select:text}
.so-dlg h2{margin:0 0 8px;font-size:20px;color:#e8c46a}
.so-dlg p{margin:6px 0 10px;color:#b9a9d6;font-size:14px;line-height:1.5}
.so-dlg textarea{width:100%;height:110px;box-sizing:border-box;background:#07060a;color:#e6ddf2;border:1px solid #4a3a66;border-radius:8px;
  padding:8px;font:12px monospace;word-break:break-all;-webkit-user-select:text;user-select:text}
.so-row{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
.so-row button{flex:1;min-width:120px;padding:12px 8px;border-radius:8px;border:1px solid #6a5a88;background:#1d1626;color:#e6ddf2;font-size:16px}
.so-row button.danger{border-color:#8a4a5a;background:#2a1418}
.so-msg{min-height:20px;margin-top:8px;font-size:14px}
.so-tabs{display:flex;gap:8px;margin-bottom:12px}
.so-tabs button{flex:1;padding:10px;border-radius:8px;border:1px solid #4a3a66;background:#15101e;color:#8d7fa6;font-size:16px}
.so-tabs button.on{background:#2a1f3a;color:#e6ddf2;border-color:#9b7ad0}
`;

function ensureStyle() {
  if (document.getElementById('so-dlg-style')) return;
  const s = document.createElement('style');
  s.id = 'so-dlg-style';
  s.textContent = CSS;
  document.head.appendChild(s);
}

export function openSaveDialog(onImported: () => void): void {
  ensureStyle();
  const back = document.createElement('div');
  back.className = 'so-dlg-back';
  back.innerHTML = `
    <div class="so-dlg">
      <div class="so-tabs"><button data-tab="export" class="on">내보내기</button><button data-tab="import">불러오기</button></div>
      <div data-pane="export">
        <h2>세이브 내보내기</h2>
        <p>아래 코드를 메모장이나 메시지에 붙여 보관하세요. 브라우저 데이터가 지워져도 이 코드로 되살릴 수 있습니다.</p>
        <textarea readonly data-code></textarea>
        <div class="so-row"><button data-copy>코드 복사</button><button data-file>파일로 저장</button></div>
        <p style="margin-top:18px">처음부터 다시 하고 싶으면 아래 버튼을 누르세요. 위 코드를 먼저 보관해 두면 나중에 되돌릴 수 있습니다.</p>
        <div class="so-row"><button data-reset class="danger">처음부터 새로 시작</button></div>
      </div>
      <div data-pane="import" style="display:none">
        <h2>세이브 불러오기</h2>
        <p>보관해 둔 코드를 붙여 넣거나 저장 파일을 고르세요. <b>지금 진행 상황은 덮어씌워집니다.</b></p>
        <textarea data-input placeholder="SO1.로 시작하는 코드"></textarea>
        <div class="so-row"><button data-pick>파일 고르기</button><button data-load class="danger">불러오기</button></div>
        <input type="file" accept=".txt,text/plain" data-filein style="display:none">
      </div>
      <div class="so-msg" data-msg></div>
      <div class="so-row"><button data-close>닫기</button></div>
    </div>`;
  document.body.appendChild(back);

  const $ = <T extends HTMLElement>(sel: string) => back.querySelector(sel) as T;
  const msg = (text: string, ok = true) => {
    const m = $('[data-msg]');
    m.textContent = text;
    m.style.color = ok ? '#8affa0' : '#ff9a8a';
  };
  const close = () => back.remove();

  const code = exportCode(state.save);
  $<HTMLTextAreaElement>('[data-code]').value = code;

  back.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) =>
    b.addEventListener('click', () => {
      back.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('on', x === b));
      back.querySelectorAll<HTMLElement>('[data-pane]').forEach((p) => (p.style.display = p.dataset.pane === b.dataset.tab ? '' : 'none'));
      msg('');
    }),
  );

  $('[data-copy]').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(code);
      msg('복사했습니다');
    } catch {
      const ta = $<HTMLTextAreaElement>('[data-code]');
      ta.focus();
      ta.select();
      msg('자동 복사가 안 돼서 코드를 선택해 두었습니다. 길게 눌러 복사하세요', false);
    }
  });

  $('[data-file]').addEventListener('click', () => {
    const blob = new Blob([code], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    const d = new Date();
    a.download = `그림자서약_저장_${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    msg('파일을 저장했습니다');
  });

  const fileIn = $<HTMLInputElement>('[data-filein]');
  $('[data-pick]').addEventListener('click', () => fileIn.click());
  fileIn.addEventListener('change', async () => {
    const f = fileIn.files?.[0];
    if (f) $<HTMLTextAreaElement>('[data-input]').value = await f.text();
  });

  $('[data-load]').addEventListener('click', () => {
    const text = $<HTMLTextAreaElement>('[data-input]').value.trim();
    // 테스트용 코드: 주문서 3종 99장씩 + 강화 비용용 골드
    if (text === '주문서99' || text.toLowerCase() === 'scroll99') {
      const m = state.save.materials;
      m.enhance += 99;
      m.protect += 99;
      m.downProtect += 99;
      state.save.gold += 20000;
      state.persist();
      close();
      onImported();
      return;
    }
    const r = importCode(text, state.inv.bagSize);
    if (!r.ok) return msg(r.reason, false);
    if (!window.confirm('지금 진행 상황을 이 저장으로 바꿀까요? 되돌릴 수 없습니다.')) return;
    state.replace(r.data);
    close();
    onImported();
  });

  $('[data-reset]').addEventListener('click', () => {
    if (!window.confirm('모든 아이템·골드·진행 상황을 지우고 처음부터 시작할까요?')) return;
    if (!window.confirm('정말 지울까요? 보관한 저장 코드가 없으면 되돌릴 수 없습니다.')) return;
    state.replace(newSave(DEFAULT_CONFIG.balance.items.bagSize));
    close();
    onImported();
  });

  $('[data-close]').addEventListener('click', close);
}
