import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteFooter } from '@/components/site-footer';

export const metadata: Metadata = {
  title: '게임 업데이트 | 나테베 친목 RPG',
  description: '홈페이지에서 볼 수 있는 정보와 카카오톡 게임 명령을 확인하세요.',
};

export default function UpdatesPage() {
  return (
    <main className="legal-page">
      <article className="legal-document">
        <header className="legal-document-header">
          <Link className="legal-inline-link" href="/">나테베 RPG 홈으로</Link>
          <h1>게임 업데이트</h1>
          <p>홈페이지에서 캐릭터와 기록을 확인하고, 게임 플레이와 보상 수령은 카카오톡 봇에서 진행하세요.</p>
        </header>

        <section>
          <h2>홈페이지에서 확인하기</h2>
          <ul>
            <li><Link className="legal-inline-link" href="/#characters">내 캐릭터</Link>에서 현재 직업, 장착 무기와 반지, 반지 치명타 수치와 옵션을 확인할 수 있습니다.</li>
            <li><Link className="legal-inline-link" href="/#dashboard">게임 대시보드</Link>에서 가방·장비·칭호, 출석·운세·기념일, 일일·주간 보스, 레이드·탑 진행, 왕궁 법령을 조회할 수 있습니다.</li>
            <li><Link className="legal-inline-link" href="/#ranking">랭킹</Link>에서 현재·이전 시즌과 전투력·탑·레이드 등 게임 순위를 페이지별로 확인할 수 있습니다. 채팅 순위는 메인 게임방에서 <code>/랭킹채팅</code>으로 확인하세요.</li>
          </ul>
        </section>

        <section>
          <h2>카카오톡에서 이용하기</h2>
          <ul>
            <li><strong>반지</strong> <code>/장비창 반지 1</code>에서 보유 번호를 확인하세요. <code>/분해 반지 일반</code>은 일반 등급 전체, <code>/분해 반지 유니크 이하</code>는 유니크 이하를 분해합니다. 등급 분해에서 착용 중인 반지는 제외됩니다.</li>
            <li><strong>누적 뽑기 미션</strong> <code>/뽑기미션</code>과 <code>/반지미션</code>으로 각각의 진행도를 확인하세요. 보상은 해당 명령 뒤에 <code>수령</code>을 붙여 받습니다.</li>
            <li><strong>보스·상자·레이드</strong> <code>/보스</code>, <code>/상자</code>, <code>/레이드</code>로 현재 상태를 확인하세요. <code>/레이드공격</code>은 연결된 1대1 봇방에서도 사용할 수 있습니다. 10분은 접수된 공격의 처리 기한입니다.</li>
            <li><strong>알림</strong> 공유 보스 클리어와 랜덤상자 획득 소식은 메인 게임방과 대상자의 연결된 1대1 봇방으로 전달됩니다. 개인 레이드와 산타 보스 시간 종료는 각각 기존 안내를 따릅니다.</li>
            <li><strong>시즌과 왕궁</strong> 시즌 보상은 <code>/시즌보상</code>으로 받습니다. 왕궁 점령자의 <code>/법령선포</code>가 완료되면 메인 게임방에 공지됩니다.</li>
            <li><strong>계정과 아이리스</strong> 다른 1대1 방을 연결할 때는 <code>/방연결요청</code>을 이용하세요. 브라우저 로그인에는 <code>/웹인증</code>, 자유 질문에는 <code>/아이리스 질문</code>을 사용하세요.</li>
          </ul>
        </section>

        <section>
          <h2>2027년 1월 업데이트</h2>
          <p>해당 업데이트가 본게임에 적용되면 카카오톡에서 이용할 수 있습니다. 실제 적용 상태는 운영 공지를 확인하세요.</p>
          <ul>
            <li><strong>은행</strong> <code>/은행</code>, <code>/입금 금액</code>, <code>/출금 금액</code>, <code>/이자받기</code>. 예치금의 연 1%를 일 단위로 적립하며 수령한 이자는 예금에 더해집니다.</li>
            <li><strong>강화표</strong> <code>/강화표 무기 1</code>과 <code>/강화표 반지 1</code>에서 +1~+100의 성공률·재료·비용과 강화 효과를 확인할 수 있습니다.</li>
            <li><strong>기간 미션</strong> <code>/일일미션</code>, <code>/주간미션</code>, <code>/월간미션</code>의 모든 목표를 채우면 기간별로 자동 지급됩니다. 새로 등장한 상자는 10분 동안 열 수 있습니다.</li>
            <li><strong>보스</strong> 일일 보스 HP 100만, 주간 보스 HP 500만. 월간 보스 베히모스는 HP 1,000만이며 매월 마지막 날 밤 11시 20분에 등장합니다. 주간·월간 아이템은 피해 순위 등에 따라 지급되며, 베히모스 피해 1~5위는 고급 승급 티켓을 각 1장 받습니다.</li>
          </ul>
        </section>

        <section>
          <h2>지난 기간 한정 이벤트</h2>
          <p>2026년 크리스마스 출석 보상, 산타 보스, 선물상자 및 12월 25일 추가 배율이 종료됐습니다.</p>
        </section>
      </article>
      <SiteFooter showSectionLinks />
    </main>
  );
}
