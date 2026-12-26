insert into public.plataformas(nombre,slug,color,orden) values
('Netflix','netflix','#E50914',1),('Disney+','disney-plus','#3457C5',2),
('Prime Video','prime-video','#1487BA',3),('HBO Max','hbo-max','#7548C8',4),
('Paramount+','paramount-plus','#1662BD',5),('Crunchyroll','crunchyroll','#E36716',6),
('ViX','vix','#DC541A',7),('Spotify','spotify','#1B9A55',8),
('YouTube','youtube','#C72B35',9),('IPTV','iptv','#277E83',10)
on conflict(slug) do nothing;
