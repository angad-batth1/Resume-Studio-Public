"""Create Finder metadata without copying a user .DS_Store."""
import sys
from inputs import cache, wheels

for _, name, _ in wheels:
    sys.path.insert(0, str(cache / name))
from ds_store import DSStore
from mac_alias import Alias


def layout(root):
    alias = Alias.for_file(str(root / '.background/install.tiff'))
    alias.volume.posix_path = b'/Volumes/Resume Studio'
    with DSStore.open(str(root / '.DS_Store'), 'w+') as store:
        store['.']['bwsp'] = dict(ShowStatusBar=False, ShowToolbar=False, ShowTabView=False,
                                 ShowPathbar=False, ShowSidebar=False, SidebarWidth=0,
                                 WindowBounds='{{160, 150}, {640, 384}}')
        store['.']['icvp'] = dict(viewOptionsVersion=1, backgroundType=2,
                                 backgroundColorRed=1., backgroundColorGreen=1., backgroundColorBlue=1.,
                                 backgroundImageAlias=alias.to_bytes(), gridOffsetX=0., gridOffsetY=0.,
                                 gridSpacing=100., arrangeBy='none', showIconPreview=True,
                                 showItemInfo=False, labelOnBottom=True, textSize=14., iconSize=112.,
                                 scrollPositionX=0., scrollPositionY=0.)
        store['.']['vSrn'] = ('long', 1)
        store['.']['vstl'] = ('type', b'icnv')
        store['Resume Studio.app']['Iloc'] = (158, 194)
        store['Applications']['Iloc'] = (482, 194)
