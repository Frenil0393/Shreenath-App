function Mask() {
  return (
    <div className="absolute bg-white inset-[-50px]" data-name="Mask">
      <div className="absolute bg-black inset-[76px] rounded-[1000px]" data-name="Shape" />
    </div>
  );
}

function Blur() {
  return <div className="absolute backdrop-blur-[20px] backdrop-filter bg-[rgba(0,0,0,0.04)] blur-[10px] filter inset-[28px_26px_24px_26px] mix-blend-hard-light rounded-[1000px]" data-name="Blur" />;
}

function Blur1() {
  return (
    <div className="absolute inset-[-26px] opacity-[0.67]" data-name="Blur">
      <Mask />
      <Blur />
    </div>
  );
}

function Fill() {
  return (
    <div className="absolute inset-0 rounded-[296px]" data-name="Fill">
      <div aria-hidden="true" className="absolute inset-0 pointer-events-none rounded-[296px]">
        <div className="absolute bg-[#333333] inset-0 mix-blend-color-dodge rounded-[296px]" />
        <div className="absolute inset-0 rounded-[296px]" style={{ backgroundImage: "linear-gradient(90deg, rgb(247, 247, 247) 0%, rgb(247, 247, 247) 100%), linear-gradient(90deg, rgba(255, 255, 255, 0.5) 0%, rgba(255, 255, 255, 0.5) 100%)" }} />
      </div>
    </div>
  );
}

function GlassEffect() {
  return <div className="absolute bg-[rgba(0,0,0,0)] inset-0 rounded-[296px]" data-name="Glass Effect" />;
}

function Bg() {
  return (
    <div className="absolute inset-[-4px]" data-name="BG">
      <Blur1 />
      <Fill />
      <GlassEffect />
    </div>
  );
}

function Tab() {
  return (
    <div className="basis-0 grow min-h-px min-w-px mr-[-5.5px] relative shrink-0" data-name="Tab 1">
      <div className="flex flex-col items-center justify-center size-full">
        <div className="box-border content-stretch flex flex-col gap-px items-center justify-center pb-[7px] pt-[6px] px-[8px] relative w-full">
          <div className="absolute bg-[#121212] bottom-0 left-0 right-[0.2px] rounded-[100px] top-0" data-name="Selection" />
          <div className="flex flex-col font-['SF_Pro:Semibold',sans-serif] font-[590] justify-center leading-[0] min-w-full relative shrink-0 text-[#5cb8ff] text-[17px] text-center w-[min-content]" style={{ fontVariationSettings: "'wdth' 100" }}>
            <p className="leading-[28px]">􀟉</p>
          </div>
          <p className="font-['SF_Pro:Semibold',sans-serif] font-[590] leading-[12px] min-w-full relative shrink-0 text-[#5cb8ff] text-[10px] text-center tracking-[-0.1px] w-[min-content]" style={{ fontVariationSettings: "'wdth' 100" }}>
            Insurance
          </p>
        </div>
      </div>
    </div>
  );
}

function Tab1() {
  return (
    <div className="basis-0 grow min-h-px min-w-px mr-[-5.5px] relative shrink-0" data-name="Tab 2">
      <div className="flex flex-col items-center justify-center size-full">
        <div className="box-border content-stretch flex flex-col gap-px items-center justify-center pb-[7px] pt-[6px] px-[8px] relative text-[#bfbfbf] text-center w-full">
          <div className="flex flex-col font-['SF_Pro:Regular',sans-serif] font-normal justify-center leading-[0] relative shrink-0 text-[17px] w-full" style={{ fontVariationSettings: "'wdth' 100" }}>
            <p className="leading-[28px]">􀀁</p>
          </div>
          <p className="font-['SF_Pro:Medium',sans-serif] font-[510] leading-[12px] relative shrink-0 text-[10px] w-full" style={{ fontVariationSettings: "'wdth' 100" }}>
            PUC
          </p>
        </div>
      </div>
    </div>
  );
}

function Tab2() {
  return (
    <div className="basis-0 grow min-h-px min-w-px mr-[-5.5px] relative shrink-0" data-name="Tab 3">
      <div className="flex flex-col items-center justify-center size-full">
        <div className="box-border content-stretch flex flex-col gap-px items-center justify-center pb-[7px] pt-[6px] px-[8px] relative text-[#bfbfbf] text-center w-full">
          <div className="flex flex-col font-['SF_Pro:Regular',sans-serif] font-normal justify-center leading-[0] relative shrink-0 text-[17px] w-full" style={{ fontVariationSettings: "'wdth' 100" }}>
            <p className="leading-[28px]">􀛤</p>
          </div>
          <p className="font-['SF_Pro:Medium',sans-serif] font-[510] leading-[12px] relative shrink-0 text-[10px] w-full" style={{ fontVariationSettings: "'wdth' 100" }}>
            Fitness
          </p>
        </div>
      </div>
    </div>
  );
}

function Tab3() {
  return (
    <div className="basis-0 grow min-h-px min-w-px mr-[-5.5px] relative shrink-0" data-name="Tab 4">
      <div className="flex flex-col items-center justify-center size-full">
        <div className="box-border content-stretch flex flex-col gap-px items-center justify-center pb-[7px] pt-[6px] px-[8px] relative text-[#bfbfbf] text-center w-full">
          <div className="flex flex-col font-['SF_Pro:Regular',sans-serif] font-normal justify-center leading-[0] relative shrink-0 text-[17px] w-full" style={{ fontVariationSettings: "'wdth' 100" }}>
            <p className="leading-[28px]">􀟇</p>
          </div>
          <p className="font-['SF_Pro:Medium',sans-serif] font-[510] leading-[12px] relative shrink-0 text-[10px] w-full" style={{ fontVariationSettings: "'wdth' 100" }}>
            Registration
          </p>
        </div>
      </div>
    </div>
  );
}

function Tab4() {
  return (
    <div className="basis-0 grow min-h-px min-w-px mr-[-5.5px] relative shrink-0" data-name="Tab 5">
      <div className="flex flex-col items-center justify-center size-full">
        <div className="box-border content-stretch flex flex-col gap-px items-center justify-center pb-[7px] pt-[6px] px-[8px] relative text-[#bfbfbf] text-center w-full">
          <div className="flex flex-col font-['SF_Pro:Regular',sans-serif] font-normal justify-center leading-[0] relative shrink-0 text-[17px] w-full" style={{ fontVariationSettings: "'wdth' 100" }}>
            <p className="leading-[28px]">􀂓</p>
          </div>
          <p className="font-['SF_Pro:Medium',sans-serif] font-[510] leading-[12px] relative shrink-0 text-[10px] w-full" style={{ fontVariationSettings: "'wdth' 100" }}>
            Pending
          </p>
        </div>
      </div>
    </div>
  );
}

function TabBarButtons() {
  return (
    <div className="basis-0 box-border content-stretch flex grow items-start justify-center min-h-px min-w-px pl-0 pr-[5.5px] py-0 relative shrink-0" data-name="Tab Bar Buttons">
      <Bg />
      <Tab />
      <Tab1 />
      <Tab2 />
      <Tab3 />
      <Tab4 />
    </div>
  );
}

export default function TabBarIPhone() {
  return (
    <div className="relative size-full" data-name="Tab Bar - iPhone">
      <div className="flex flex-row justify-center size-full">
        <div className="box-border content-stretch flex items-start justify-center pb-[25px] pt-[16px] px-[25px] relative size-full">
          <TabBarButtons />
        </div>
      </div>
    </div>
  );
}
