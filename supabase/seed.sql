insert into public.plataformas(nombre,slug,color,icono,orden) values
('Netflix','netflix','#E50914','tv',1),('Disney+','disney-plus','#3457C5','tv',2),
('Prime Video','prime-video','#1487BA','tv',3),('HBO Max','hbo-max','#7548C8','tv',4),
('Paramount+','paramount-plus','#1662BD','tv',5),('Crunchyroll','crunchyroll','#E36716','tv',6),
('ViX','vix','#DC541A','tv',7),('Spotify','spotify','#1B9A55','music',8),
('YouTube','youtube','#C72B35','video',9),('IPTV','iptv','#277E83','tv',10)
on conflict(slug) do nothing;
