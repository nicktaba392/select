# The window the download opens as (dmgbuild): Select at the left, Applications at the right, how to open it the first time under them.
import os
app = os.environ['APP']
files = [app]
symlinks = {'Applications': '/Applications'}
icon = os.environ['ICON']
background = os.environ['BACK']
icon_locations = {os.path.basename(app): (165, 158), 'Applications': (495, 158)}
# (its title bar counts in the height; the picture goes on under the end of the window, so that nothing is cut on any Mac)
window_rect = ((240, 160), (660, 500))
default_view = 'icon-view'
show_icon_preview = False
show_status_bar = show_tab_view = show_toolbar = show_pathbar = show_sidebar = False
icon_size = 120
text_size = 13
filesystem = 'HFS+'
# its own guess forgets what nineteen thousand small files take beside themselves; what stays empty takes no room in the finished file
size = '3600M'
format = 'ULFO'
