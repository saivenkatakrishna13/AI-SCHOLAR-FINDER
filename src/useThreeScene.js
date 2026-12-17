import {useEffect,useRef,useState} from 'react';
import {getAgentSceneSnapshot} from './agentEvents';

// One visual idea for the landing page: a stack of research documents. The
// student profile sits at the front, the shortlist behind it, and an official
// source excerpt behind them. One slow movement separates the layers so the
// evidence becomes visible, then closes again. This hook still owns every GPU
// resource, DOM label and listener, and it keeps the existing reduced-motion,
// hidden-tab, resize and context-loss behaviour.
export default function useThreeScene({root,canvas,tags,dark,paused}) {
  const [status,setStatus]=useState('loading');
  const settings=useRef({dark,paused}),refresh=useRef(()=>{});
  settings.current={dark,paused};
  useEffect(()=>{
    const host=root.current,cv=canvas.current,labelLayer=tags.current;
    const motion=matchMedia('(prefers-reduced-motion: reduce)');
    let disposed=false,renderer,scene,camera,frameId=0,resizeObserver;
    let cleanupScene=()=>{};
    let reduced=motion.matches||!!navigator.connection?.saveData;
    let width=0,height=0,mx=0,my=0,lastFrame=0,elapsed=0,frames=0,pointerSeen=false;
    let renderFrame=()=>{},drawTextures=()=>{};
    let ready=false,tiltX=0,tiltY=0;
    const palette=darkMode=>darkMode
      ?{paper:'#ebe4d6',ink:'#262320',muted:'#6f6759',line:'#cdc2ae',accent:'#334499',edge:'#3a352c',wash:'#dfe4ff'}
      :{paper:'#fdfaf3',ink:'#1d1c19',muted:'#6c6659',line:'#ded5c4',accent:'#2f47c4',edge:'#d9cfbb',wash:'#eaeeff'};
    function stop(){cancelAnimationFrame(frameId);frameId=0;lastFrame=0;}
    function loop(now){
      frameId=0;
      if(disposed||document.hidden||settings.current.paused||reduced||!ready)return;
      if(!lastFrame)lastFrame=now;
      const delta=now-lastFrame;
      if(delta>=1000/(width<=800?24:30)){elapsed+=Math.min(delta,100)/1000;lastFrame=now;renderFrame(elapsed);}
      frameId=requestAnimationFrame(loop);
    }
    function start(){if(!frameId&&!disposed&&!document.hidden&&!settings.current.paused&&!reduced&&ready)frameId=requestAnimationFrame(loop);}
    function resize(){
      if(!renderer)return;
      width=host.clientWidth;height=host.clientHeight;
      renderer.setPixelRatio(Math.min(devicePixelRatio||1,width<=800?1:1.5));
      renderer.setSize(width,height,false);camera.aspect=width/Math.max(height,1);camera.updateProjectionMatrix();
      renderFrame(elapsed);
    }
    function pointer(event){if(reduced||event.pointerType!=='mouse')return;const box=host.getBoundingClientRect();mx=(event.clientX-box.left)/box.width-.5;my=(event.clientY-box.top)/box.height-.5;pointerSeen=true;}
    function leave(){mx=0;my=0;}
    function scroll(){if(reduced||settings.current.paused)renderFrame(elapsed);}
    function visibility(){if(document.hidden)stop();else{renderFrame(elapsed);start();}}
    function changed(){reduced=motion.matches||!!navigator.connection?.saveData;stop();setStatus(reduced?'static':'webgl');renderFrame(elapsed);start();}
    function lost(event){event.preventDefault();stop();ready=false;labelLayer.replaceChildren();setStatus('fallback');}
    // Documents are drawn once into canvas textures. No image or network request
    // is needed, and a theme change redraws the same documents in the new palette.
    function documentTexture(draw,colors){
      const surface=document.createElement('canvas');surface.width=540;surface.height=716;
      const context=surface.getContext('2d');
      context.fillStyle=colors.paper;context.fillRect(0,0,surface.width,surface.height);
      context.fillStyle=colors.accent;context.fillRect(0,0,surface.width,10);
      context.strokeStyle=colors.line;context.lineWidth=2;context.strokeRect(1,1,surface.width-2,surface.height-2);
      draw(context,colors,surface.width,surface.height);
      return surface;
    }
    function lines(context,colors,x,y,widths,{gap=22,height=9,color=colors.muted}={}){
      context.fillStyle=color;
      widths.forEach((ratio,index)=>{context.globalAlpha=index===0?.85:.45;context.fillRect(x,y+index*gap,ratio*(context.canvas.width-2*x),height);});
      context.globalAlpha=1;
    }
    function drawProfile(context,colors,W){
      context.fillStyle=colors.muted;context.font='600 17px Helvetica,Arial,sans-serif';context.fillText('SAMPLE PROFILE',54,74);
      context.fillStyle=colors.accent;context.beginPath();context.arc(94,166,40,0,Math.PI*2);context.fill();
      context.fillStyle=colors.paper;context.font='600 34px Georgia,serif';context.fillText('A',78,178);
      context.fillStyle=colors.ink;context.font='400 34px Georgia,serif';context.fillText('Anika Rao',150,160);
      context.fillStyle=colors.muted;context.font='400 20px Helvetica,Arial,sans-serif';context.fillText('B.Tech Computer Science',150,192);
      context.strokeStyle=colors.line;context.beginPath();context.moveTo(54,240);context.lineTo(W-54,240);context.stroke();
      const fields=[
        ['STUDY GOAL','MSc in Computer Science'],
        ['DESTINATIONS','Canada, Germany, Singapore'],
        ['FUNDING NEED','Tuition and living expenses'],
      ];
      fields.forEach(([label,value],index)=>{
        const top=292+index*104;
        context.fillStyle=colors.muted;
        context.font='600 16px Helvetica,Arial,sans-serif';
        context.fillText(label,54,top);
        context.fillStyle=colors.ink;
        context.font='400 27px Georgia,serif';
        context.fillText(value,54,top+35);
      });
      context.fillStyle=colors.wash;
      context.fillRect(54,590,W-108,64);
      context.fillStyle=colors.accent;
      context.fillRect(54,590,5,64);
      context.font='600 19px Helvetica,Arial,sans-serif';
      context.fillText('Target intake · Fall 2027',76,629);
    }
    function drawShortlist(context,colors,W){
      context.fillStyle=colors.muted;context.font='600 17px Helvetica,Arial,sans-serif';context.fillText('SHORTLIST · 10 FOUND',54,74);
      context.fillStyle=colors.ink;context.font='400 30px Georgia,serif';context.fillText('Possibilities',54,126);
      const rows=[[.52,.72,true],[.46,.64,false],[.58,.7,false]];
      rows.forEach(([title,sub,highlight],index)=>{
        const top=180+index*158;
        if(highlight){context.fillStyle=colors.wash;context.fillRect(40,top-18,W-80,134);context.fillStyle=colors.accent;context.fillRect(40,top-18,4,134);}
        context.fillStyle=colors.line;context.fillRect(60,top,72,72);
        context.strokeStyle=colors.line;context.lineWidth=2;context.strokeRect(60,top,72,72);
        context.fillStyle=colors.ink;context.globalAlpha=.72;context.fillRect(154,top+8,title*(W-230),14);
        context.globalAlpha=.4;context.fillRect(154,top+36,sub*(W-230),9);
        context.globalAlpha=1;
        context.fillStyle=highlight?colors.accent:colors.line;context.fillRect(154,top+74,86,3);
        context.fillStyle=colors.muted;context.font='400 15px Helvetica,Arial,sans-serif';context.fillText(index===0?'Funding and intake quoted':'Source lead',154,top+62);
      });
      context.fillStyle=colors.line;context.fillRect(54,660,W-108,2);
      context.fillStyle=colors.muted;context.font='400 16px Helvetica,Arial,sans-serif';context.fillText('Why each one fits you.',54,700);
    }
    function drawExcerpt(context,colors,W){
      context.fillStyle=colors.accent;context.font='600 15px Helvetica,Arial,sans-serif';context.fillText('OFFICIAL SOURCE · EXCERPT',54,74);
      context.fillStyle=colors.muted;context.font='400 17px Helvetica,Arial,sans-serif';context.fillText('example.edu/funding',54,106);
      context.strokeStyle=colors.line;context.beginPath();context.moveTo(54,136);context.lineTo(W-54,136);context.stroke();
      context.fillStyle=colors.ink;context.font='400 24px Georgia,serif';context.fillText('Funding for your intake',54,192);
      lines(context,colors,54,230,[.94,.88,.96,.7,.84,.58]);
      context.fillStyle=colors.wash;context.fillRect(44,430,W-88,116);
      context.fillStyle=colors.accent;context.fillRect(44,430,4,116);
      context.fillStyle=colors.ink;context.font='italic 400 22px Georgia,serif';
      context.fillText('“The award covers full tuition for',74,470);
      context.fillText('the 2027 intake.”',74,502);
      lines(context,colors,54,576,[.9,.82,.66]);
      context.fillStyle=colors.muted;context.font='400 15px Helvetica,Arial,sans-serif';context.fillText('Read 14 Dec 2026 · quoted, not summarised',54,676);
    }
    async function initialise(){
      const THREE=await import('./landingThree');
      if(disposed)return;
      const context=cv.getContext('webgl2',{alpha:true,antialias:host.clientWidth>800,powerPreference:'low-power'});
      if(!context){setStatus('fallback');return;}
      renderer=new THREE.WebGLRenderer({canvas:cv,context,alpha:true,antialias:host.clientWidth>800});
      scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(34,1,.1,100);
      const group=new THREE.Group();scene.add(group);
      const pages=[
        {z:.62,draw:drawProfile,label:'Your profile',offset:[0,.15]},
        {z:0,draw:drawShortlist,label:'Shortlist',offset:[0,-.1]},
        {z:-.62,draw:drawExcerpt,label:'Official excerpt',offset:[0,-.2]},
      ];
      // One soft contact shadow per sheet. All three planes share a single
      // texture, so the stack needs no real-time shadow map or extra lights.
      const shadowCanvas=document.createElement('canvas');
      shadowCanvas.width=400;shadowCanvas.height=510;
      const shadowContext=shadowCanvas.getContext('2d');
      shadowContext.shadowBlur=22;
      shadowContext.shadowColor='rgba(22,25,46,.55)';
      shadowContext.fillRect(36,36,328,438);
      shadowContext.clearRect(36,36,328,438);
      const shadowTexture=new THREE.CanvasTexture(shadowCanvas);
      const documents=pages.map((page,index)=>{
        const surface=documentTexture(page.draw,palette(!!settings.current.dark));
        const texture=new THREE.CanvasTexture(surface);
        texture.colorSpace='srgb';
        texture.anisotropy=Math.min(4,renderer.capabilities?.getMaxAnisotropy?.()||1);
        const material=new THREE.MeshBasicMaterial({map:texture,transparent:true,opacity:index===2?.96:1});
        const sheet=new THREE.Mesh(new THREE.BoxGeometry(3.02,4.02,.035),new THREE.MeshBasicMaterial({color:palette(!!settings.current.dark).edge}));
        const face=new THREE.Mesh(new THREE.PlaneGeometry(3,4),material);
        face.position.z=.02;
        const shadow=new THREE.Mesh(new THREE.PlaneGeometry(3.66,4.66),
          new THREE.MeshBasicMaterial({map:shadowTexture,transparent:true,opacity:.5,depthWrite:false}));
        shadow.position.set(.025,-.035,-.025);
        sheet.add(face,shadow);group.add(sheet);
        const label=document.createElement('div');
        label.className='landing-stack-label';label.dataset.layer=index===0?'profile':index===1?'shortlist':'excerpt';
        label.textContent=page.label;labelLayer.appendChild(label);
        return {sheet,face,material,texture,surface,draw:page.draw,page,label};
      });
      drawTextures=()=>{
        const colors=palette(!!settings.current.dark);
        for(const document of documents){
          const surface=documentTexture(document.draw,colors);
          const target=document.surface.getContext('2d');
          target.clearRect(0,0,document.surface.width,document.surface.height);
          target.drawImage(surface,0,0);
          document.texture.needsUpdate=true;
          document.sheet.material.color.set(colors.edge);
        }
      };
      const vector=new THREE.Vector3();
      // One slow, deliberate movement: separate, hold so the excerpt is
      // readable, then close. Touch and reduced motion get a composed still.
      const separation=t=>{
        if(reduced)return .55;
        const phase=(t%19)/19;
        if(phase<.16)return phase/.16;
        if(phase<.62)return 1;
        if(phase<.8)return 1-(phase-.62)/.18;
        return 0;
      };
      renderFrame=t=>{
        if(disposed||!renderer||document.hidden)return;
        const s=motion.matches?.55:separation(t);
        const mobile=width<=820;
        const eased=s<.5?2*s*s:1-Math.pow(-2*s+2,2)/2;
        documents.forEach((document,index)=>{
          const layer=index-1;
          const spread=-layer*eased*.32;
          document.sheet.position.set(layer*(.46+.24*eased),document.page.offset[1]+layer*(.28+.12*eased),document.page.z+spread);
          document.sheet.rotation.set(.04,-.12+layer*.09,layer*-.10);
          const depth=document.sheet.position.z;
          document.label.style.opacity=String(.85+.15*eased);
          document.label.dataset.depth=depth.toFixed(2);
        });
        tiltX+=(mx-tiltX)*.09;tiltY+=(my-tiltY)*.09;
        group.rotation.y=-.24+(reduced?0:tiltX*.22+Math.sin(t*.35)*.025);
        group.rotation.x=.09-(reduced?0:tiltY*.14);
        // Fit the stack between the navigation and the headline on short and tall phones.
        const mobileHeight=width<=360?340:width<=460?400:450;
        const mobileScale=Math.min(.68,(mobileHeight-115)*1.45/height,width*1.38/height);
        group.position.y=mobile?(height-mobileHeight-68)*3.72/height:-.05;
        group.position.x=mobile?0:Math.min(3.8,camera.aspect*1.58);
        group.scale.setScalar(mobile?mobileScale:Math.min(.88,camera.aspect*.58));
        camera.position.z=mobile?12.2:10.5;
        camera.lookAt(0,0,0);
        scene.updateMatrixWorld();camera.updateMatrixWorld();
        // Labels sit outside the paper edge and step down the stack, so they
        // never cover the document they describe.
        const labelOffsets=[[96,92],[96,0],[96,-92]];
        documents.forEach((document,index)=>{
          vector.setFromMatrixPosition(document.face.matrixWorld);vector.project(camera);
          const x=(vector.x*.5+.5)*width,y=(-vector.y*.5+.5)*height;
          const [dx,dy]=labelOffsets[index];
          document.label.style.left=`${Math.max(64,Math.min(width-70,x+(mobile?dx:width*.105)))}px`;
          document.label.style.top=`${Math.max(36,Math.min(height-30,y+dy))}px`;
        });
        cv.style.opacity=String(Math.max(.2,1-Math.min(host.scrollTop/Math.max(height,1),2)*.42));
        renderer.render(scene,camera);cv.dataset.frames=String(++frames);
        const live=getAgentSceneSnapshot();cv.dataset.agent=live.agent||'';cv.dataset.run=live.status||'';
      };
      cleanupScene=()=>{
        const geometries=new Set(),materials=new Set(),textures=new Set();
        scene.traverse(object=>{if(object.geometry)geometries.add(object.geometry);if(object.material)(Array.isArray(object.material)?object.material:[object.material]).forEach(material=>{materials.add(material);if(material.map)textures.add(material.map);});});
        geometries.forEach(geometry=>geometry.dispose());materials.forEach(material=>material.dispose());textures.forEach(texture=>texture.dispose());scene.clear();
      };
      ready=true;setStatus(reduced?'static':'webgl');resize();renderFrame(elapsed);
      refresh.current=()=>{drawTextures();stop();renderFrame(elapsed);start();};
      resizeObserver=new ResizeObserver(resize);resizeObserver.observe(host);
      host.addEventListener('pointermove',pointer,{passive:true});host.addEventListener('pointerleave',leave);
      host.addEventListener('scroll',scroll,{passive:true});window.addEventListener('resize',resize);
      document.addEventListener('visibilitychange',visibility);motion.addEventListener('change',changed);cv.addEventListener('webglcontextlost',lost);
      start();
    }
    initialise().catch(()=>{if(!disposed)setStatus('fallback');});
    return()=>{
      disposed=true;refresh.current=()=>{};stop();resizeObserver?.disconnect();
      host.removeEventListener('pointermove',pointer);host.removeEventListener('pointerleave',leave);host.removeEventListener('scroll',scroll);window.removeEventListener('resize',resize);
      document.removeEventListener('visibilitychange',visibility);motion.removeEventListener('change',changed);cv.removeEventListener('webglcontextlost',lost);
      labelLayer.replaceChildren();cleanupScene();renderer?.dispose();renderer?.forceContextLoss();
    };
  },[root,canvas,tags]);
  useEffect(()=>{refresh.current();},[dark,paused]);
  return status;
}
